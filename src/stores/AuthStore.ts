import { makeAutoObservable, runInAction } from 'mobx';
import {
  API_BASE_URL,
  ApiError,
  BITRIX_AUTHORIZE_BASE,
  BITRIX_CLIENT_ID,
  OAUTH_CALLBACK_ENDPOINT,
  apiClient,
} from '../api/client';
import { refreshTokenVault } from '../api/tokenVault';
import type { AuthTokenResponse, UserPermissions } from '../types/api';

const OAUTH_STATE_SESSION_KEY = 'dmc_oauth_state';
const ASCII_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * Generates 12 random English alphabet letters (A-Z, a-z), no digits, never fixed.
 */
export function generateOAuthState(): string {
  const result: string[] = [];
  const limit = 256 - (256 % ASCII_LETTERS.length); // 208 -> uniform across 52 letters
  const buffer = new Uint8Array(24);

  while (result.length < 12) {
    crypto.getRandomValues(buffer);
    for (let i = 0; i < buffer.length && result.length < 12; i++) {
      if (buffer[i] < limit) {
        result.push(ASCII_LETTERS[buffer[i] % ASCII_LETTERS.length]);
      }
    }
  }
  return result.join('');
}

export class AuthStore {
  // Strictly held in memory only; never persisted to localStorage/sessionStorage/IndexedDB
  accessToken: string | null = null;
  expiresIn: number | null = null;

  permissions: UserPermissions | null = null;
  permissionsLoaded = false;

  isExchangingCode = false;
  isLoadingPermissions = false;
  isLoggingOut = false;
  authError: string | null = null;

  private refreshInFlight: Promise<boolean> | null = null;
  private onSessionCleared?: () => void;

  constructor(onSessionCleared?: () => void) {
    this.onSessionCleared = onSessionCleared;
    makeAutoObservable<AuthStore, 'refreshInFlight' | 'onSessionCleared'>(this, {
      refreshInFlight: false,
      onSessionCleared: false,
    });

    apiClient.setAuthDelegate({
      getAccessToken: () => this.accessToken,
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

  loginWithBitrix(): void {
    this.authError = null;
    const state = generateOAuthState();
    try {
      sessionStorage.setItem(OAUTH_STATE_SESSION_KEY, state);
    } catch {
      // Ignore if sessionStorage is restricted
    }

    const params = new URLSearchParams({
      client_id: BITRIX_CLIENT_ID,
      state,
    });
    const authorizeUrl = `${BITRIX_AUTHORIZE_BASE}?${params.toString()}`;
    window.location.assign(authorizeUrl);
  }

  async handleOAuthCallback(code: string, returnedState?: string | null): Promise<boolean> {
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
            this.authError = 'Некорректный параметр состояния авторизации. Повторите вход.';
            this.isExchangingCode = false;
          });
          return false;
        }
      } catch {
        // Ignore if sessionStorage unavailable
      }

      const callbackParams = new URLSearchParams({ code });
      if (returnedState) {
        callbackParams.set('state', returnedState);
      }

      const response = await fetch(`${OAUTH_CALLBACK_ENDPOINT}?${callbackParams.toString()}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });

      if (response.status === 401) {
        // 401 — code is invalid, do not issue/store tokens
        runInAction(() => {
          this.accessToken = null;
          this.authError = 'Код авторизации недействителен. Попробуйте войти снова.';
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 403) {
        // 403 — login forbidden, do not issue tokens, do not show or request reason
        runInAction(() => {
          this.accessToken = null;
          this.authError = 'Вход запрещён.';
          this.isExchangingCode = false;
        });
        return false;
      }

      if (response.status === 503) {
        // 503 — Bitrix24 unavailable, never show error text externally
        runInAction(() => {
          this.accessToken = null;
          this.authError = 'Сервис авторизации временно недоступен. Попробуйте позже.';
          this.isExchangingCode = false;
        });
        return false;
      }

      if (!response.ok) {
        runInAction(() => {
          this.accessToken = null;
          this.authError = 'Не удалось завершить вход через Битрикс24.';
          this.isExchangingCode = false;
        });
        return false;
      }

      const data = (await response.json()) as AuthTokenResponse;
      if (!data.access_token || !data.refresh_token) {
        runInAction(() => {
          this.accessToken = null;
          this.authError = 'Получен некорректный ответ от сервиса авторизации.';
          this.isExchangingCode = false;
        });
        return false;
      }

      await refreshTokenVault.save(data.refresh_token);

      runInAction(() => {
        this.accessToken = data.access_token;
        this.expiresIn = typeof data.expires_in === 'number' ? data.expires_in : null;
        this.isExchangingCode = false;
      });

      await this.loadPermissions();
      return true;
    } catch {
      runInAction(() => {
        this.accessToken = null;
        this.authError = 'Ошибка соединения с сервером авторизации.';
        this.isExchangingCode = false;
      });
      return false;
    }
  }

  async loadPermissions(): Promise<void> {
    if (!this.accessToken) return;
    runInAction(() => {
      this.isLoadingPermissions = true;
    });

    try {
      const perms = await apiClient.request<UserPermissions>('/users/me/permissions', {
        method: 'GET',
      });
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
   * Called once on 401: sends the same access token (even expired) in Authorization header
   * and { refresh_token } in JSON body.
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
    const currentAccess = this.accessToken;

    if (!refreshToken || !currentAccess) {
      await this.clearSession();
      return false;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${currentAccess}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      // 401 or 503 on refresh -> clear session and show login screen (never show 503 reason)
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
        if (typeof data.expires_in === 'number') {
          this.expiresIn = data.expires_in;
        }
      });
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
        await apiClient.request<void>('/auth/logout', {
          method: 'POST',
          responseType: 'void',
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
    await refreshTokenVault.clear();
    runInAction(() => {
      this.accessToken = null;
      this.expiresIn = null;
      this.permissions = null;
      this.permissionsLoaded = false;
      this.isLoadingPermissions = false;
    });
    this.onSessionCleared?.();
  }
}
