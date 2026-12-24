import { makeAutoObservable, runInAction } from "mobx";
import {
  // API_BASE_URL,
  // AUTH_EXCHANGE_ENDPOINT,
  ApiError,
  // BITRIX_AUTHORIZE_BASE,
  // BITRIX_CLIENT_ID,
  // OAUTH_CALLBACK_ENDPOINT,
  apiClient,
} from "../api/client";
import { refreshTokenVault } from "../api/tokenVault";
import type { AuthTokenResponse, UserPermissions } from "../types/api";
import config from "../config.json";
import { setAccessTokenProvider, subReq } from "../api/api.config";

const OAUTH_STATE_SESSION_KEY = "dmc_oauth_state";
const ASCII_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const REFRESH_LEAD_TIME_MS = 30_000;

function getAuthExchangeErrorMessage(
  error: unknown,
  unauthorizedMessage: string,
): string {
  if (!(error instanceof ApiError)) {
    return "Ошибка соединения с сервером авторизации.";
  }

  switch (error.status) {
    case 401:
      return unauthorizedMessage;
    case 403:
      return "Вход запрещён.";
    case 503:
      return "Сервис авторизации временно недоступен. Попробуйте позже.";
    case 0:
      return "Ошибка соединения с сервером авторизации.";
    default:
      return "Не удалось завершить вход через Битрикс24.";
  }
}

/**
 * Generates 12 random English alphabet letters (A-Z, a-z), no digits, never fixed.
 */
export function generateOAuthState(): string {
  const result: string[] = [];
  const limit = 256 - (256 % ASCII_LETTERS.length);
  const buffer = new Uint8Array(24);

  while (result.length < 12) {
    crypto.getRandomValues(buffer);
    for (let i = 0; i < buffer.length && result.length < 12; i++) {
      if (buffer[i] < limit) {
        result.push(ASCII_LETTERS[buffer[i] % ASCII_LETTERS.length]);
      }
    }
  }
  return result.join("");
}

export class AuthStore {
  // Strictly held in memory only; never persisted to localStorage/sessionStorage/IndexedDB
  accessToken: string | null = null;
  expiresIn: number | null = null;
  expiresAt: number | null = null;

  permissions: UserPermissions | null = null;
  permissionsLoaded = false;

  isInitializing = true;
  isRedirectingToBitrix = false;
  isExchangingCode = false;
  isRefreshingOnBoot = false;
  isLoadingPermissions = false;
  isLoggingOut = false;
  authFlow: "idle" | "redirecting" | "oauth" | "refresh" = "idle";
  authError: string | null = null;

  private refreshInFlight: Promise<boolean> | null = null;
  private bootstrapPromise: Promise<void> | null = null;
  private refreshTimerId: number | null = null;
  private onSessionCleared?: () => void;

  constructor(onSessionCleared?: () => void) {
    this.onSessionCleared = onSessionCleared;
    makeAutoObservable<
      AuthStore,
      "refreshInFlight" | "bootstrapPromise" | "refreshTimerId" | "onSessionCleared"
    >(this, {
      refreshInFlight: false,
      bootstrapPromise: false,
      refreshTimerId: false,
      onSessionCleared: false,
    });

    setAccessTokenProvider(() => this.accessToken);
    apiClient.setAuthDelegate({
      getAccessToken: () => this.accessToken,
      isTokenExpiringSoon: () => this.isTokenExpiringSoon(),
      refreshSession: () => this.refreshSession(),
      clearSession: () => this.clearSession(),
      onForbidden: () => {
        if (this.accessToken && !this.isLoadingPermissions) {
          void this.loadPermissions();
        }
      },
    });
  }

  get isAuthenticated(): boolean {
    return Boolean(this.accessToken);
  }

  get currentUserId(): number | null {
    return this.permissions?.id ?? null;
  }

  get currentGroupId(): number | null {
    return this.permissions?.group_id ?? null;
  }

  get isSuperuser(): boolean {
    return this.permissions?.is_superuser === true;
  }

  get canUploadFiles(): boolean {
    return this.permissions?.perm_files_upload === true;
  }

  get canPublishNews(): boolean {
    return this.permissions?.perm_news_publish === true;
  }

  get canManageUsers(): boolean {
    return this.permissions?.perm_users_manage === true;
  }

  clearError(): void {
    this.authError = null;
  }

  cancelRedirect(): void {
    this.isRedirectingToBitrix = false;
    if (this.authFlow === "redirecting") {
      this.authFlow = "idle";
    }
  }

  isTokenExpiringSoon(): boolean {
    if (!this.accessToken || !this.expiresAt) return false;
    return Date.now() >= this.expiresAt - REFRESH_LEAD_TIME_MS;
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimerId !== null) {
      window.clearTimeout(this.refreshTimerId);
      this.refreshTimerId = null;
    }
  }

  private scheduleRefreshTimer(expiresInSec?: number | null): void {
    this.clearRefreshTimer();
    if (!expiresInSec || expiresInSec <= 0) {
      this.expiresAt = null;
      return;
    }

    const ttlMs = expiresInSec * 1000;
    this.expiresAt = Date.now() + ttlMs;
    const delayMs = Math.max(5_000, ttlMs - REFRESH_LEAD_TIME_MS);

    this.refreshTimerId = window.setTimeout(() => {
      void this.refreshSession();
    }, delayMs);
  }

  /**
   * Initializes session on app load:
   * 1. Handles /auth/callback?ticket=... (POST /auth/exchange)
   * 2. Handles /oauth/callback?code=... (GET /oauth/callback)
   * 3. Checks existing refresh_token in isolated vault and refreshes session if valid
   */
  async bootstrapSession(): Promise<void> {
    if (this.bootstrapPromise) {
      return this.bootstrapPromise;
    }
    this.bootstrapPromise = this.performBootstrap();
    return this.bootstrapPromise;
  }

  private async performBootstrap(): Promise<void> {
    try {
      const url = new URL(window.location.href);
      const normalizedPath = url.pathname.replace(/\/+$/, "");
      const ticket = url.searchParams.get("ticket");
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const basePath = import.meta.env.BASE_URL || "/";

      if (ticket) {
        window.history.replaceState({}, document.title, basePath);
        runInAction(() => {
          this.authFlow = "oauth";
          this.isExchangingCode = true;
          this.isInitializing = false;
        });
        await this.handleTicketCallback(ticket);
        return;
      }

      if (normalizedPath.endsWith("/oauth/callback") && code) {
        window.history.replaceState({}, document.title, basePath);
        runInAction(() => {
          this.authFlow = "oauth";
          this.isExchangingCode = true;
          this.isInitializing = false;
        });
        await this.handleOAuthCallback(code, state);
        return;
      }

      // Check if refresh_token exists separately and validate/restore session via /auth/refresh
      const { refreshToken } = await refreshTokenVault.getSession();
      if (refreshToken) {
        runInAction(() => {
          this.authFlow = "refresh";
          this.isRefreshingOnBoot = true;
        });
        const refreshed = await this.refreshSession();
        if (refreshed) {
          await this.loadPermissions();
        }
      }
    } finally {
      runInAction(() => {
        this.isRefreshingOnBoot = false;
        this.isInitializing = false;
        if (!this.isExchangingCode && !this.isLoadingPermissions) {
          this.authFlow = "idle";
        }
      });
    }
  }

  loginWithBitrix(): void {
    this.authError = null;
    this.authFlow = "redirecting";
    this.isRedirectingToBitrix = true;
    const state = generateOAuthState();
    try {
      sessionStorage.setItem(OAUTH_STATE_SESSION_KEY, state);
    } catch {
      // Ignore if sessionStorage is restricted
    }

    const params = new URLSearchParams({
      client_id: config.BITRIX_CLIENT_ID,
      state,
    });
    const authorizeUrl = `${config.BITRIX_API}oauth/authorize/?${params.toString()}`;
    window.location.assign(authorizeUrl);
  }

  async handleTicketCallback(ticket: string): Promise<boolean> {
    runInAction(() => {
      this.isExchangingCode = true;
      this.authError = null;
    });

    try {
      const data = await apiClient.request<Partial<AuthTokenResponse>>(
        `auth/exchange?ticket=${encodeURIComponent(ticket)}`,
        { method: "POST", skipAuthRefresh: true, expectedStatus: 200 },
      );
      return this.applyTokenResponse(data);
    } catch (error) {
      if (
        error instanceof ApiError &&
        [401, 403, 503].includes(error.status)
      ) {
        await refreshTokenVault.clear();
      }
      runInAction(() => {
        this.accessToken = null;
        this.authError = getAuthExchangeErrorMessage(
          error,
          "Сессия авторизации недействительна или истекла. Повторите вход.",
        );
        this.isExchangingCode = false;
        this.authFlow = "idle";
      });
      return false;
    }
  }

  async handleOAuthCallback(
    code: string,
    returnedState?: string | null,
  ): Promise<boolean> {
    runInAction(() => {
      this.isExchangingCode = true;
      this.authError = null;
    });

    try {
      let expectedState: string | null = null;
      let storageAvailable = true;
      try {
        expectedState = sessionStorage.getItem(OAUTH_STATE_SESSION_KEY);
        sessionStorage.removeItem(OAUTH_STATE_SESSION_KEY);
      } catch {
        storageAvailable = false;
      }

      if (
        !returnedState ||
        (storageAvailable && (!expectedState || expectedState !== returnedState))
      ) {
        runInAction(() => {
          this.accessToken = null;
          this.authError =
            "Некорректный параметр состояния авторизации. Повторите вход.";
          this.isExchangingCode = false;
        });
        return false;
      }

      const callbackParams = new URLSearchParams({
        code,
        state: returnedState,
      });

      const data = await apiClient.request<Partial<AuthTokenResponse>>(
        `oauth/callback?${callbackParams.toString()}`,
        {
          method: "GET",
          client: subReq,
          skipAuthRefresh: true,
          expectedStatus: 200,
        },
      );
      return this.applyTokenResponse(data);
    } catch (error) {
      runInAction(() => {
        this.accessToken = null;
        this.authError = getAuthExchangeErrorMessage(
          error,
          "Код авторизации недействителен. Попробуйте войти снова.",
        );
        this.isExchangingCode = false;
        this.authFlow = "idle";
      });
      return false;
    }
  }

  private async applyTokenResponse(
    data: Partial<AuthTokenResponse>,
  ): Promise<boolean> {
    if (!data.access_token || !data.refresh_token) {
      runInAction(() => {
        this.accessToken = null;
        this.authError = "Получен некорректный ответ от сервиса авторизации.";
        this.isExchangingCode = false;
      });
      return false;
    }

    await refreshTokenVault.save(data.refresh_token, data.access_token);

    const validExpiresIn =
      typeof data.expires_in === "number" &&
      Number.isFinite(data.expires_in) &&
      data.expires_in > 0
        ? data.expires_in
        : null;

    runInAction(() => {
      this.accessToken = data.access_token ?? null;
      this.expiresIn = validExpiresIn;
      this.isLoadingPermissions = true;
      this.isExchangingCode = false;
      this.authError = null;
    });

    this.scheduleRefreshTimer(this.expiresIn);
    await this.loadPermissions();
    runInAction(() => {
      this.authFlow = "idle";
    });
    return true;
  }

  async loadPermissions(): Promise<void> {
    if (!this.accessToken) return;
    runInAction(() => {
      this.isLoadingPermissions = true;
    });

    try {
      const perms = await apiClient.request<UserPermissions>(
        "/users/me/permissions",
        {
          method: "GET",
        },
      );
      runInAction(() => {
        this.permissions = {
          id: typeof perms?.id === "number" ? perms.id : undefined,
          is_superuser: Boolean(perms?.is_superuser),
          group_id: typeof perms?.group_id === "number" ? perms.group_id : null,
          perm_files_upload: Boolean(perms?.perm_files_upload),
          perm_news_publish: Boolean(perms?.perm_news_publish),
          perm_users_manage: Boolean(perms?.perm_users_manage),
        };
        this.permissionsLoaded = true;
        this.isLoadingPermissions = false;
      });
    } catch (err) {
      runInAction(() => {
        this.isLoadingPermissions = false;
        if (err instanceof ApiError && err.status !== 401) {
          this.permissions = {
            id: undefined,
            is_superuser: false,
            group_id: null,
            perm_files_upload: false,
            perm_news_publish: false,
            perm_users_manage: false,
          };
          this.permissionsLoaded = true;
        }
      });
    }
  }

  /**
   * Checks refresh_token and requests POST /auth/refresh.
   * Includes current access_token in Authorization header when present (even if expired).
   * 401 or 503 on refresh clears session and returns to login screen without exposing 503 reason.
   */
  async refreshSession(): Promise<boolean> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = this.performRefresh();
    try {
      return await this.refreshInFlight;
    } finally {
      this.refreshInFlight = null;
    }
  }

  private async performRefresh(): Promise<boolean> {
    const { refreshToken, accessToken: storedAccessToken } =
      await refreshTokenVault.getSession();
    if (!refreshToken) {
      await this.clearSession();
      return false;
    }

    const bearerForRefresh = this.accessToken ?? storedAccessToken;

    try {
      const data = await apiClient.request<Partial<AuthTokenResponse>>(
        "auth/refresh",
        {
          method: "POST",
          body: { refresh_token: refreshToken },
          authTokenOverride: bearerForRefresh,
          skipAuthRefresh: true,
        },
      );

      if (!data.access_token) {
        await this.clearSession();
        return false;
      }

      const nextRefreshToken = data.refresh_token ?? refreshToken;
      await refreshTokenVault.save(nextRefreshToken, data.access_token);

      runInAction(() => {
        this.accessToken = data.access_token ?? null;
        if (
          typeof data.expires_in === "number" &&
          Number.isFinite(data.expires_in) &&
          data.expires_in > 0
        ) {
          this.expiresIn = data.expires_in;
        }
      });

      this.scheduleRefreshTimer(this.expiresIn);
      void this.loadPermissions();
      return true;
    } catch {
      await this.clearSession();
      return false;
    }
  }

  async logout(): Promise<void> {
    runInAction(() => {
      this.isLoggingOut = true;
    });
    try {
      if (this.accessToken) {
        await apiClient.request<void>("/auth/logout", {
          method: "POST",
          responseType: "void",
          skipAuthRefresh: true,
        });
      }
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      await this.clearSession();
      runInAction(() => {
        this.isLoggingOut = false;
      });
    }
  }

  async clearSession(): Promise<void> {
    this.clearRefreshTimer();
    await refreshTokenVault.clear();
    runInAction(() => {
      this.accessToken = null;
      this.expiresIn = null;
      this.expiresAt = null;
      this.permissions = null;
      this.permissionsLoaded = false;
      this.isLoadingPermissions = false;
    });
    this.onSessionCleared?.();
  }
}
