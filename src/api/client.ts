// export const API_BASE_URL = 'https://exchange.dmc-mact.ru/exchange/api/v1';
// export const OAUTH_CALLBACK_ENDPOINT = 'https://exchange.dmc-mact.ru/oauth/callback';
// export const AUTH_EXCHANGE_ENDPOINT =
//   typeof window !== 'undefined' && window.location.origin === 'https://exchange.dmc-mact.ru'
//     ? '/auth/exchange'
//     : 'https://exchange.dmc-mact.ru/auth/exchange';
// export const BITRIX_AUTHORIZE_BASE = 'https://mact.bitrix24.ru/oauth/authorize/';
// export const BITRIX_CLIENT_ID = 'local.6b0fd7ff2b2147.44591119';
import config from "../config.json";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface AuthSessionDelegate {
  getAccessToken: () => string | null;
  isTokenExpiringSoon?: () => boolean;
  refreshSession: () => Promise<boolean>;
  clearSession: () => Promise<void>;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  isMultipart?: boolean;
  responseType?: "json" | "blob" | "void";
  skipAuthRefresh?: boolean;
}

export class ApiClient {
  private delegate: AuthSessionDelegate | null = null;

  setAuthDelegate(delegate: AuthSessionDelegate): void {
    this.delegate = delegate;
  }

  async request<T>(
    path: string,
    options: RequestOptions = {},
    isRetry = false,
  ): Promise<T> {
    if (
      !options.skipAuthRefresh &&
      !isRetry &&
      this.delegate?.getAccessToken() &&
      this.delegate.isTokenExpiringSoon?.()
    ) {
      await this.delegate.refreshSession();
    }

    const url = path.startsWith("http") ? path : `${config.API_BASE_URL}${path}`;
    const headers = new Headers();

    const accessToken = this.delegate?.getAccessToken();
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }

    let bodyPayload: BodyInit | undefined;
    if (options.body !== undefined) {
      if (options.isMultipart && options.body instanceof FormData) {
        bodyPayload = options.body;
      } else {
        headers.set("Content-Type", "application/json");
        bodyPayload = JSON.stringify(options.body);
      }
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: bodyPayload,
      });
    } catch {
      throw new ApiError(
        0,
        "Не удалось подключиться к серверу корпоративного файлообменника.",
      );
    }

    if (
      response.status === 401 &&
      !options.skipAuthRefresh &&
      !isRetry &&
      this.delegate
    ) {
      const refreshed = await this.delegate.refreshSession();
      if (refreshed) {
        return this.request<T>(path, options, true);
      }
      throw new ApiError(401, "Сессия истекла. Выполните вход повторно.");
    }

    if (response.status === 401) {
      if (!options.skipAuthRefresh && this.delegate) {
        await this.delegate.clearSession();
      }
      throw new ApiError(401, "Требуется авторизация.");
    }

    // Security policy: never expose or request external check reason on 403
    if (response.status === 403) {
      throw new ApiError(
        403,
        "Недостаточно прав для выполнения этого действия.",
      );
    }

    // Security policy: never expose 503 error text externally
    if (response.status === 503) {
      throw new ApiError(503, "Сервис временно недоступен. Попробуйте позже.");
    }

    if (!response.ok) {
      const safeMessage = await this.extractSafeErrorMessage(response);
      throw new ApiError(response.status, safeMessage);
    }

    if (options.responseType === "void" || response.status === 204) {
      return undefined as T;
    }

    if (options.responseType === "blob") {
      return (await response.blob()) as T;
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }
    return JSON.parse(text) as T;
  }

  private async extractSafeErrorMessage(response: Response): Promise<string> {
    try {
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const data = (await response.json()) as Record<string, unknown>;
        const detail =
          typeof data.detail === "string"
            ? data.detail
            : typeof data.message === "string"
              ? data.message
              : typeof data.error === "string"
                ? data.error
                : "";
        if (detail) return detail;
      }
    } catch {
      // Ignore parse failures and fall back to status-based messages
    }

    switch (response.status) {
      case 404:
        return "Запрашиваемый объект не найден.";
      case 409:
        return "Конфликт данных: объект с таким именем уже существует или папка не пуста.";
      case 422:
        return "Некорректные данные запроса.";
      default:
        return `Ошибка сервера (${response.status}).`;
    }
  }
}

export const apiClient = new ApiClient();
