import { makeAutoObservable, runInAction } from 'mobx';
import { apiClient } from '../api/client';
import type { ActivityFilters, ActivityRecord, UserPermissions, UserRecord } from '../types/api';

function normalizeActivity(raw: unknown): ActivityRecord[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).activity ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list.map((entry, idx) => {
    const obj = (entry ?? {}) as Record<string, unknown>;
    const objectTarget =
      typeof obj.target === 'string'
        ? obj.target
        : typeof obj.resource === 'string'
          ? obj.resource
          : [obj.object_type, obj.object_name ?? obj.object_id]
              .filter((v): v is string | number => v !== null && v !== undefined && String(v).trim() !== '')
              .map(String)
              .join(': ') || undefined;
    const detailsText =
      typeof obj.details === 'string'
        ? obj.details
        : obj.details && typeof obj.details === 'object'
          ? Object.entries(obj.details as Record<string, unknown>)
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(', ') || undefined
          : undefined;
    return {
      id: String(obj.id ?? `${idx}-${obj.created_at ?? ''}`),
      user_id: String(obj.user_id ?? ''),
      user_name:
        typeof obj.user_name === 'string'
          ? obj.user_name
          : typeof obj.user_login === 'string'
            ? obj.user_login
            : undefined,
      action: String(obj.action ?? ''),
      target: objectTarget,
      details: detailsText,
      created_at: String(obj.created_at ?? obj.timestamp ?? ''),
    };
  });
}

function normalizeUsers(raw: unknown): UserRecord[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).users ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list.map((entry) => {
    const obj = (entry ?? {}) as Record<string, unknown>;
    return {
      id: String(obj.id ?? ''),
      name: typeof obj.name === 'string' ? obj.name : typeof obj.full_name === 'string' ? obj.full_name : undefined,
      email: typeof obj.email === 'string' ? obj.email : undefined,
      bitrix_id: obj.bitrix_id !== undefined && obj.bitrix_id !== null ? String(obj.bitrix_id) : undefined,
      permissions:
        obj.permissions && typeof obj.permissions === 'object'
          ? (obj.permissions as Partial<UserPermissions>)
          : {
              perm_files_upload: Boolean(obj.perm_files_upload),
              perm_news_publish: Boolean(obj.perm_news_publish),
              perm_users_manage: Boolean(obj.perm_users_manage),
            },
    };
  });
}

export class AdminStore {
  users: UserRecord[] = [];
  activityLogs: ActivityRecord[] = [];

  filters: ActivityFilters = {
    user_id: '',
    action: '',
    from: '',
    to: '',
  };

  loadingUsers = false;
  loadingActivity = false;
  savingPermissions = false;
  usersEndpointAvailable = true;
  error: string | null = null;

  private activityAbortController: AbortController | null = null;
  private usersAbortController: AbortController | null = null;
  private activityRequestId = 0;
  private usersRequestId = 0;

  constructor() {
    makeAutoObservable<
      AdminStore,
      'activityAbortController' | 'usersAbortController' | 'activityRequestId' | 'usersRequestId'
    >(this, {
      activityAbortController: false,
      usersAbortController: false,
      activityRequestId: false,
      usersRequestId: false,
    });
  }

  reset(): void {
    this.activityAbortController?.abort();
    this.usersAbortController?.abort();
    this.activityAbortController = null;
    this.usersAbortController = null;
    this.activityRequestId += 1;
    this.usersRequestId += 1;
    this.users = [];
    this.activityLogs = [];
    this.filters = { user_id: '', action: '', from: '', to: '' };
    this.loadingUsers = false;
    this.loadingActivity = false;
    this.savingPermissions = false;
    this.usersEndpointAvailable = true;
    this.error = null;
  }

  setFilter<K extends keyof ActivityFilters>(key: K, value: string): void {
    this.filters[key] = value;
  }

  resetFilters(): void {
    this.filters = { user_id: '', action: '', from: '', to: '' };
  }

  async loadAll(): Promise<void> {
    await Promise.all([this.loadActivity(), this.loadUsers()]);
  }

  async loadUsers(): Promise<void> {
    this.usersAbortController?.abort();
    const controller = new AbortController();
    this.usersAbortController = controller;
    const reqId = ++this.usersRequestId;

    runInAction(() => {
      this.loadingUsers = true;
    });

    try {
      const raw = await apiClient.request<unknown>('/users', {
        method: 'GET',
        signal: controller.signal,
      });
      if (reqId !== this.usersRequestId) return;
      runInAction(() => {
        this.users = normalizeUsers(raw);
        this.usersEndpointAvailable = true;
        this.loadingUsers = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.usersRequestId) return;
      runInAction(() => {
        this.usersEndpointAvailable = false;
        this.loadingUsers = false;
      });
    }
  }

  get discoveredUsers(): UserRecord[] {
    if (this.users.length > 0) return this.users;
    const map = new Map<string, UserRecord>();
    for (const log of this.activityLogs) {
      if (log.user_id && !map.has(log.user_id)) {
        map.set(log.user_id, {
          id: log.user_id,
          name: log.user_name,
        });
      }
    }
    return Array.from(map.values());
  }

  async loadActivity(): Promise<void> {
    this.activityAbortController?.abort();
    const controller = new AbortController();
    this.activityAbortController = controller;
    const reqId = ++this.activityRequestId;

    runInAction(() => {
      this.loadingActivity = true;
      this.error = null;
    });

    const params = new URLSearchParams();
    if (this.filters.user_id.trim()) params.set('user_id', this.filters.user_id.trim());
    if (this.filters.action.trim()) params.set('action', this.filters.action.trim());
    if (this.filters.from.trim()) params.set('from', this.filters.from.trim());
    if (this.filters.to.trim()) params.set('to', this.filters.to.trim());

    const qs = params.toString();
    const path = qs ? `/activity?${qs}` : '/activity';

    try {
      const raw = await apiClient.request<unknown>(path, {
        method: 'GET',
        signal: controller.signal,
      });
      if (reqId !== this.activityRequestId) return;
      runInAction(() => {
        this.activityLogs = normalizeActivity(raw);
        this.loadingActivity = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.activityRequestId) return;
      runInAction(() => {
        this.loadingActivity = false;
        this.error = err instanceof Error ? err.message : 'Не удалось загрузить журнал действий.';
      });
    }
  }

  async updateUserPermissions(
    userId: string,
    permissions: UserPermissions,
  ): Promise<string | null> {
    const trimmedId = userId.trim();
    if (!trimmedId) {
      return 'Укажите идентификатор пользователя.';
    }

    runInAction(() => {
      this.savingPermissions = true;
    });

    try {
      await apiClient.request(`/users/${encodeURIComponent(trimmedId)}/permissions`, {
        method: 'PATCH',
        body: {
          perm_files_upload: Boolean(permissions.perm_files_upload),
          perm_news_publish: Boolean(permissions.perm_news_publish),
          perm_users_manage: Boolean(permissions.perm_users_manage),
        },
      });

      runInAction(() => {
        const idx = this.users.findIndex((u) => u.id === trimmedId);
        if (idx >= 0) {
          this.users[idx] = { ...this.users[idx], permissions: { ...permissions } };
        }
      });

      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось обновить права пользователя.';
    } finally {
      runInAction(() => {
        this.savingPermissions = false;
      });
    }
  }
}
