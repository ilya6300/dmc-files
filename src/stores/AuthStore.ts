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
import { req } from "../api/api.config";

const OAUTH_STATE_SESSION_KEY = "dmc_oauth_state";
const ASCII_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const REFRESH_LEAD_TIME_MS = 30_000;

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
  isExchangingCode = false;
  isLoadingPermissions = false;
  isLoggingOut = false;
  authError: string | null = null;

  private refreshInFlight: Promise<boolean> | null = null;
  private refreshTimerId: number | null = null;
  private onSessionCleared?: () => void;

  constructor(onSessionCleared?: () => void) {
    this.onSessionCleared = onSessionCleared;
    makeAutoObservable<
      AuthStore,
      "refreshInFlight" | "refreshTimerId" | "onSessionCleared"
    >(this, {
      refreshInFlight: false,
      refreshTimerId: false,
      onSessionCleared: false,
    });

    apiClient.setAuthDelegate({
      getAccessToken: () => this.accessToken,
      isTokenExpiringSoon: () => this.isTokenExpiringSoon(),
      refreshSession: () => this.refreshSession(),
      clearSession: () => this.clearSession(),
    });
  }

  get isAuthenticated(): boolean {
    return Boolean(this.accessToken);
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
    const url = new URL(window.location.href);
    const normalizedPath = url.pathname.replace(/\/+$/, "");
    const ticket = url.searchParams.get("ticket");
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    console.log("!Bootstrap session: 1", {
      normalizedPath,
      ticket,
      code,
      state,
    });
    if (ticket) {
      runInAction(() => {
        this.isInitializing = false;
      });
      const ok = await this.handleTicketCallback(ticket);
      if (ok) {
        window.history.replaceState({}, document.title, "/");
      }
      console.log("!Bootstrap auth: 2", ticket, ok);
      return;
    }

    if (normalizedPath === "/oauth/callback" && code) {
      runInAction(() => {
        this.isInitializing = false;
      });
      const ok = await this.handleOAuthCallback(code, state);
      if (ok) {
        window.history.replaceState({}, document.title, "/");
      }
      console.log("!Bootstrap oauth: 3", code, ok);
      return;
    }

    // Check if refresh_token exists separately and validate/restore session via /auth/refresh
    const storedRefresh = await refreshTokenVault.get();
    if (storedRefresh) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        await this.loadPermissions();
      }
    }

    runInAction(() => {
      this.isInitializing = false;
    });
  }

  loginWithBitrix(): void {
    this.authError = null;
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
      const response = await req.post<AuthTokenResponse>(
        `/auth/exchange?ticket=${encodeURIComponent(ticket)}`,
      );
      // const response = await fetch(`${config.API_BASE_URL}/auth/exchange`, {
      //   method: "POST",
      //   headers: {
      //     "Content-Type": "application/json",
      //     Accept: "application/json",
      //   },
      //   body: JSON.stringify({ ticket }),
      // });
      console.log("!handleTicketCallback: 4", ticket, response);
      if (response.status === 401) {
        await refreshTokenVault.clear();
        runInAction(() => {
          this.accessToken = null;
          this.authError =
            "Сессия авторизации недействительна или истекла. Повторите вход.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 403) {
        await refreshTokenVault.clear();
        runInAction(() => {
          this.accessToken = null;
          this.authError = "Вход запрещён.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 503) {
        await refreshTokenVault.clear();
        runInAction(() => {
          this.accessToken = null;
          this.authError =
            "Сервис авторизации временно недоступен. Попробуйте позже.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (!response.ok) {
        runInAction(() => {
          this.accessToken = null;
          this.authError = "Не удалось завершить вход через Битрикс24.";
          this.isExchangingCode = false;
        });
        return false;
      }

      const data = (await response.json()) as Partial<AuthTokenResponse>;
      return this.applyTokenResponse(data);
    } catch {
      runInAction(() => {
        this.accessToken = null;
        this.authError = "Ошибка соединения с сервером авторизации.";
        this.isExchangingCode = false;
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
      try {
        const expectedState = sessionStorage.getItem(OAUTH_STATE_SESSION_KEY);
        sessionStorage.removeItem(OAUTH_STATE_SESSION_KEY);
        if (expectedState && returnedState && expectedState !== returnedState) {
          runInAction(() => {
            this.authError =
              "Некорректный параметр состояния авторизации. Повторите вход.";
            this.isExchangingCode = false;
          });
          return false;
        }
      } catch {
        // Ignore if sessionStorage unavailable
      }

      const callbackParams = new URLSearchParams({ code });
      if (returnedState) {
        callbackParams.set("state", returnedState);
      }

      const response = await fetch(
        `${config.SUB_API_BASE_URL}oauth/callback?${callbackParams.toString()}`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
          },
        },
      );

      if (response.status === 401) {
        runInAction(() => {
          this.accessToken = null;
          this.authError =
            "Код авторизации недействителен. Попробуйте войти снова.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 403) {
        runInAction(() => {
          this.accessToken = null;
          this.authError = "Вход запрещён.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 503) {
        runInAction(() => {
          this.accessToken = null;
          this.authError =
            "Сервис авторизации временно недоступен. Попробуйте позже.";
          this.isExchangingCode = false;
        });
        return false;
      }

      if (!response.ok) {
        runInAction(() => {
          this.accessToken = null;
          this.authError = "Не удалось завершить вход через Битрикс24.";
          this.isExchangingCode = false;
        });
        return false;
      }

      const data = (await response.json()) as Partial<AuthTokenResponse>;
      return this.applyTokenResponse(data);
    } catch {
      runInAction(() => {
        this.accessToken = null;
        this.authError = "Ошибка соединения с сервером авторизации.";
        this.isExchangingCode = false;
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

    await refreshTokenVault.save(data.refresh_token);

    runInAction(() => {
      this.accessToken = data.access_token ?? null;
      this.expiresIn =
        typeof data.expires_in === "number" ? data.expires_in : null;
      this.isExchangingCode = false;
      this.authError = null;
    });

    this.scheduleRefreshTimer(this.expiresIn);
    await this.loadPermissions();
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
    const refreshToken = await refreshTokenVault.get();
    if (!refreshToken) {
      await this.clearSession();
      return false;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    try {
      const response = await fetch(`${config.API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers,
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (response.status === 401 || response.status === 503 || !response.ok) {
        await this.clearSession();
        return false;
      }

      const data = (await response.json()) as Partial<AuthTokenResponse>;
      if (!data.access_token) {
        await this.clearSession();
        return false;
      }

      if (data.refresh_token) {
        await refreshTokenVault.save(data.refresh_token);
      }

      runInAction(() => {
        this.accessToken = data.access_token ?? null;
        if (typeof data.expires_in === "number") {
          this.expiresIn = data.expires_in;
        }
      });

      this.scheduleRefreshTimer(this.expiresIn);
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
