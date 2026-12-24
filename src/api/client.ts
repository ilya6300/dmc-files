import axios, {
  type AxiosInstance,
  type AxiosResponse,
} from "axios";
import { req } from "./api.config";

const SAFE_DETAIL_STATUSES = new Set([400, 404, 409, 422]);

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
  onForbidden?: () => void;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  isMultipart?: boolean;
  responseType?: "json" | "blob" | "void";
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
  authTokenOverride?: string | null;
  client?: AxiosInstance;
  expectedStatus?: number;
  signal?: AbortSignal;
  onUploadProgress?: (loaded: number, total?: number) => void;
}

function isSafeSameOriginPath(path: string, client: AxiosInstance): boolean {
  if (path.startsWith("//")) {
    throw new ApiError(400, "Некорректный адрес запроса.");
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) {
    const parsed = new URL(path);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new ApiError(400, "Недопустимый протокол запроса.");
    }
    const baseUrl = client.defaults.baseURL;
    if (!baseUrl) return false;
    return parsed.origin === new URL(baseUrl).origin;
  }

  return true;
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
    let attemptedPreRefresh = false;
    if (
      !options.skipAuth &&
      !options.skipAuthRefresh &&
      !isRetry &&
      this.delegate?.getAccessToken() &&
      this.delegate.isTokenExpiringSoon?.()
    ) {
      attemptedPreRefresh = true;
      const refreshed = await this.delegate.refreshSession();
      if (!refreshed) {
        throw new ApiError(401, "Сессия истекла. Выполните вход повторно.");
      }
    }

    const activeClient = options.client ?? req;
    const sameOrigin = isSafeSameOriginPath(path, activeClient);

    const headers: Record<string, string> = {
      ...(options.headers ?? {}),
    };
    const accessToken =
      !options.skipAuth && sameOrigin
        ? (this.delegate?.getAccessToken() ?? options.authTokenOverride ?? null)
        : null;
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    if (
      options.body !== undefined &&
      !options.isMultipart &&
      !headers["Content-Type"]
    ) {
      headers["Content-Type"] = "application/json";
    }

    let response: AxiosResponse<T>;
    try {
      response = await activeClient.request<T>({
        url: path,
        method: options.method ?? "GET",
        data: options.body,
        headers,
        signal: options.signal,
        onUploadProgress: options.onUploadProgress
          ? (event) => {
              options.onUploadProgress?.(event.loaded, event.total);
            }
          : undefined,
        responseType:
          options.responseType === "blob"
            ? "blob"
            : options.responseType === "void"
              ? "text"
              : "json",
      });
    } catch (error) {
      if (axios.isCancel(error)) {
        throw new DOMException("Aborted", "AbortError");
      }
      if (!axios.isAxiosError(error)) {
        throw error;
      }

      const errorResponse = error.response;
      if (!errorResponse) {
        throw new ApiError(
          0,
          "Не удалось подключиться к серверу корпоративного файлообменника.",
        );
      }
      const status = errorResponse.status;

      if (
        status === 401 &&
        !options.skipAuth &&
        !options.skipAuthRefresh &&
        !isRetry &&
        !attemptedPreRefresh &&
        this.delegate
      ) {
        const refreshed = await this.delegate.refreshSession();
        if (refreshed) {
          return this.request<T>(path, options, true);
        }
        throw new ApiError(401, "Сессия истекла. Выполните вход повторно.");
      }

      if (status === 401) {
        if (!options.skipAuth && !options.skipAuthRefresh && this.delegate) {
          await this.delegate.clearSession();
        }
        throw new ApiError(401, "Требуется авторизация.");
      }

      if (status === 403) {
        if (!options.skipAuth && this.delegate?.onForbidden) {
          this.delegate.onForbidden();
        }
        throw new ApiError(
          403,
          "Недостаточно прав для выполнения этого действия.",
        );
      }

      if (status === 503) {
        throw new ApiError(503, "Сервис временно недоступен. Попробуйте позже.");
      }

      const message = await this.extractSafeErrorMessage(errorResponse);
      throw new ApiError(status, message);
    }

    if (
      options.expectedStatus !== undefined &&
      response.status !== options.expectedStatus
    ) {
      throw new ApiError(
        response.status,
        `Ошибка сервера (${response.status}).`,
      );
    }

    if (options.responseType === "void" || response.status === 204) {
      return undefined as T;
    }

    if (options.responseType === "blob") {
      return response.data as T;
    }

    if (response.data === "") {
      return undefined as T;
    }
    return response.data;
  }

  private async extractSafeErrorMessage(
    response: AxiosResponse<unknown>,
  ): Promise<string> {
    if (response.status >= 500) {
      return "Внутренняя ошибка сервера. Попробуйте позже.";
    }

    if (SAFE_DETAIL_STATUSES.has(response.status)) {
      try {
        const contentType = String(response.headers["content-type"] ?? "");
        if (contentType.includes("application/json")) {
          let data = response.data;
          if (data instanceof Blob) {
            data = await data.text();
          }
          if (typeof data === "string") {
            data = JSON.parse(data) as unknown;
          }
          if (data && typeof data === "object") {
            const errorData = data as Record<string, unknown>;
            const rawDetail =
              typeof errorData.detail === "string"
                ? errorData.detail
                : typeof errorData.message === "string"
                  ? errorData.message
                  : typeof errorData.error === "string"
                    ? errorData.error
                    : "";
            const sanitized = rawDetail.replace(/[\x00-\x1f\x7f]/g, " ").trim();
            if (sanitized) {
              return sanitized.length > 300
                ? `${sanitized.slice(0, 300)}…`
                : sanitized;
            }
          }
        }
      } catch {
        // Ignore parse failures and fall back to status-based messages.
      }
    }

    switch (response.status) {
      case 404:
        return "Запрашиваемый объект не найден.";
      case 409:
        return "Конфликт данных: объект с таким именем уже существует или папка не пуста.";
      case 422:
        return "Некорректные данные запроса.";
      default:
        return `Ошибка запроса (${response.status}).`;
    }
  }
}

export const apiClient = new ApiClient();
