import { makeAutoObservable, runInAction } from 'mobx';
import { ApiError, apiClient } from '../api/client';
import type {
  ActivityFilters,
  ActivityRecord,
  AdminUserRecord,
  CreateGroupPayload,
  UpdateGroupPayload,
  UpdateUserPayload,
  UserGroup,
  UserPermissionFlags,
} from '../types/api';

export function getEffectiveUserPermissions(user: AdminUserRecord): UserPermissionFlags {
  if (user.is_superuser) {
    return {
      perm_files_upload: true,
      perm_news_publish: true,
      perm_users_manage: true,
    };
  }
  return {
    perm_files_upload: Boolean(user.perm_files_upload || user.group?.perm_files_upload),
    perm_news_publish: Boolean(user.perm_news_publish || user.group?.perm_news_publish),
    perm_users_manage: Boolean(user.perm_users_manage || user.group?.perm_users_manage),
  };
}

export function getUserDisplayName(user: Pick<AdminUserRecord, 'id' | 'name' | 'last_name'>): string {
  const full = [user.name, user.last_name].filter((s) => s && s.trim() !== '').join(' ').trim();
  return full || `Пользователь #${user.id}`;
}

export function getUserInitials(user: Pick<AdminUserRecord, 'name' | 'last_name'>): string {
  const first = (user.name ?? '').trim().charAt(0).toUpperCase();
  const last = (user.last_name ?? '').trim().charAt(0).toUpperCase();
  return `${first}${last}` || '?';
}

function normalizeGroup(raw: unknown): UserGroup | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = Number(obj.id);
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!Number.isFinite(id) || !name) return null;
  return {
    id,
    name,
    perm_files_upload: Boolean(obj.perm_files_upload),
    perm_news_publish: Boolean(obj.perm_news_publish),
    perm_users_manage: Boolean(obj.perm_users_manage),
  };
}

function normalizeGroups(raw: unknown): UserGroup[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).groups ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map(normalizeGroup)
    .filter((g): g is UserGroup => g !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

function normalizeAdminUser(raw: unknown): AdminUserRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = Number(obj.id);
  if (!Number.isFinite(id)) return null;

  const group = normalizeGroup(obj.group);
  const groupId =
    typeof obj.group_id === 'number' && Number.isFinite(obj.group_id)
      ? obj.group_id
      : group
        ? group.id
        : null;

  return {
    id,
    name: typeof obj.name === 'string' ? obj.name : '',
    last_name: typeof obj.last_name === 'string' ? obj.last_name : '',
    personal_photo:
      typeof obj.personal_photo === 'string' && obj.personal_photo.trim() !== ''
        ? obj.personal_photo.trim()
        : null,
    is_superuser: Boolean(obj.is_superuser),
    group_id: groupId,
    group: groupId !== null ? group : null,
    perm_files_upload: Boolean(obj.perm_files_upload),
    perm_news_publish: Boolean(obj.perm_news_publish),
    perm_users_manage: Boolean(obj.perm_users_manage),
    created_at: typeof obj.created_at === 'string' ? obj.created_at : undefined,
    updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : undefined,
  };
}

function normalizeAdminUsers(raw: unknown): AdminUserRecord[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).users ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map(normalizeAdminUser)
    .filter((u): u is AdminUserRecord => u !== null)
    .sort((a, b) => a.id - b.id);
}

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

function mapGroupError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 409) {
      return 'Группа с таким названием уже существует.';
    }
    if (err.status === 404) {
      return 'Группа не найдена.';
    }
    if (err.status === 422) {
      return 'Название группы должно содержать от 1 до 255 символов.';
    }
    if (err.status === 403) {
      return 'Недостаточно прав для выполнения этого действия.';
    }
    return err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

export interface AdminStoreCallbacks {
  getCurrentUserId?: () => number | null;
  getCurrentGroupId?: () => number | null;
  onCurrentPermissionsChanged?: () => Promise<void> | void;
}

export class AdminStore {
  users: AdminUserRecord[] = [];
  groups: UserGroup[] = [];
  activityLogs: ActivityRecord[] = [];

  filters: ActivityFilters = {
    user_id: '',
    action: '',
    from: '',
    to: '',
  };

  loadingUsers = false;
  loadingGroups = false;
  loadingActivity = false;
  savingPermissions = false;
  savingGroup = false;
  updatingUserIds: Record<number, boolean> = {};
  updatingGroupIds: Record<number, boolean> = {};

  error: string | null = null;
  adminError: string | null = null;

  private activityAbortController: AbortController | null = null;
  private usersAbortController: AbortController | null = null;
  private groupsAbortController: AbortController | null = null;
  private activityRequestId = 0;
  private usersRequestId = 0;
  private groupsRequestId = 0;
  private callbacks: AdminStoreCallbacks = {};

  constructor(callbacks?: AdminStoreCallbacks) {
    if (callbacks) {
      this.callbacks = callbacks;
    }
    makeAutoObservable<
      AdminStore,
      | 'activityAbortController'
      | 'usersAbortController'
      | 'groupsAbortController'
      | 'activityRequestId'
      | 'usersRequestId'
      | 'groupsRequestId'
      | 'callbacks'
    >(this, {
      activityAbortController: false,
      usersAbortController: false,
      groupsAbortController: false,
      activityRequestId: false,
      usersRequestId: false,
      groupsRequestId: false,
      callbacks: false,
    });
  }

  setCallbacks(callbacks: AdminStoreCallbacks): void {
    this.callbacks = callbacks;
  }

  reset(): void {
    this.activityAbortController?.abort();
    this.usersAbortController?.abort();
    this.groupsAbortController?.abort();
    this.activityAbortController = null;
    this.usersAbortController = null;
    this.groupsAbortController = null;
    this.activityRequestId += 1;
    this.usersRequestId += 1;
    this.groupsRequestId += 1;
    this.users = [];
    this.groups = [];
    this.activityLogs = [];
    this.filters = { user_id: '', action: '', from: '', to: '' };
    this.loadingUsers = false;
    this.loadingGroups = false;
    this.loadingActivity = false;
    this.savingPermissions = false;
    this.savingGroup = false;
    this.updatingUserIds = {};
    this.updatingGroupIds = {};
    this.error = null;
    this.adminError = null;
  }

  setFilter<K extends keyof ActivityFilters>(key: K, value: string): void {
    this.filters[key] = value;
  }

  resetFilters(): void {
    this.filters = { user_id: '', action: '', from: '', to: '' };
  }

  isUpdatingUser(userId: number): boolean {
    return Boolean(this.updatingUserIds[userId]);
  }

  isUpdatingGroup(groupId: number): boolean {
    return Boolean(this.updatingGroupIds[groupId]);
  }

  get superuserCount(): number {
    return this.users.filter((u) => u.is_superuser).length;
  }

  canDemoteSuperuser(userId: number): boolean {
    const user = this.users.find((u) => u.id === userId);
    if (!user || !user.is_superuser) return true;
    return this.users.some((u) => u.id !== userId && u.is_superuser);
  }

  getMemberCount(groupId: number): number {
    return this.users.filter((u) => u.group_id === groupId).length;
  }

  async loadAdminDirectory(): Promise<void> {
    runInAction(() => {
      this.adminError = null;
    });
    // Per spec: load groups before user forms/selects
    await this.loadGroups();
    await this.loadUsers();
  }

  async loadGroups(): Promise<void> {
    this.groupsAbortController?.abort();
    const controller = new AbortController();
    this.groupsAbortController = controller;
    const reqId = ++this.groupsRequestId;

    runInAction(() => {
      this.loadingGroups = true;
      this.adminError = null;
    });

    try {
      const raw = await apiClient.request<unknown>('/users/groups', {
        method: 'GET',
        signal: controller.signal,
      });
      if (reqId !== this.groupsRequestId) return;
      runInAction(() => {
        this.groups = normalizeGroups(raw);
        this.loadingGroups = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.groupsRequestId) return;
      runInAction(() => {
        this.loadingGroups = false;
        this.adminError =
          err instanceof Error ? err.message : 'Не удалось загрузить список групп.';
      });
    }
  }

  async loadUsers(): Promise<void> {
    this.usersAbortController?.abort();
    const controller = new AbortController();
    this.usersAbortController = controller;
    const reqId = ++this.usersRequestId;

    runInAction(() => {
      this.loadingUsers = true;
      this.adminError = null;
    });

    try {
      const raw = await apiClient.request<unknown>('/users', {
        method: 'GET',
        signal: controller.signal,
      });
      if (reqId !== this.usersRequestId) return;
      runInAction(() => {
        this.users = normalizeAdminUsers(raw);
        this.loadingUsers = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.usersRequestId) return;
      runInAction(() => {
        this.loadingUsers = false;
        this.adminError =
          err instanceof Error ? err.message : 'Не удалось загрузить список сотрудников.';
      });
    }
  }

  async updateUser(
    userId: number,
    payload: UpdateUserPayload,
  ): Promise<{ user: AdminUserRecord | null; error: string | null }> {
    if (payload.is_superuser === false && !this.canDemoteSuperuser(userId)) {
      return {
        user: null,
        error: 'Нельзя снять роль суперьюзера у последнего суперьюзера в системе.',
      };
    }

    const body: Record<string, unknown> = {};
    if (payload.is_superuser !== undefined) {
      body.is_superuser = Boolean(payload.is_superuser);
    }
    if (payload.group_id !== undefined) {
      body.group_id = payload.group_id === null ? null : Number(payload.group_id);
    }
    if (payload.perm_files_upload !== undefined) {
      body.perm_files_upload = Boolean(payload.perm_files_upload);
    }
    if (payload.perm_news_publish !== undefined) {
      body.perm_news_publish = Boolean(payload.perm_news_publish);
    }
    if (payload.perm_users_manage !== undefined) {
      body.perm_users_manage = Boolean(payload.perm_users_manage);
    }

    runInAction(() => {
      this.updatingUserIds = { ...this.updatingUserIds, [userId]: true };
    });

    try {
      const raw = await apiClient.request<unknown>(
        `/users/${encodeURIComponent(String(userId))}`,
        {
          method: 'PATCH',
          body,
        },
      );
      const updated = normalizeAdminUser(raw);
      if (updated) {
        runInAction(() => {
          const idx = this.users.findIndex((u) => u.id === updated.id);
          if (idx >= 0) {
            const next = [...this.users];
            next[idx] = updated;
            this.users = next;
          }
        });
      }

      const currentUserId = this.callbacks.getCurrentUserId?.();
      if (currentUserId !== null && currentUserId !== undefined && currentUserId === userId) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }

      return { user: updated, error: null };
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return { user: null, error: 'Сотрудник или выбранная группа не найдены.' };
      }
      if (err instanceof ApiError && err.status === 403) {
        await this.callbacks.onCurrentPermissionsChanged?.();
        return { user: null, error: 'Недостаточно прав для выполнения этого действия.' };
      }
      return {
        user: null,
        error: err instanceof Error ? err.message : 'Не удалось обновить данные сотрудника.',
      };
    } finally {
      runInAction(() => {
        const next = { ...this.updatingUserIds };
        delete next[userId];
        this.updatingUserIds = next;
      });
    }
  }

  async createGroup(
    payload: CreateGroupPayload,
  ): Promise<{ group: UserGroup | null; error: string | null }> {
    const trimmed = payload.name.trim();
    if (!trimmed || trimmed.length > 255) {
      return {
        group: null,
        error: 'Название группы должно содержать от 1 до 255 символов.',
      };
    }

    runInAction(() => {
      this.savingGroup = true;
    });

    try {
      const raw = await apiClient.request<unknown>('/users/groups', {
        method: 'POST',
        body: {
          name: trimmed,
          perm_files_upload: Boolean(payload.perm_files_upload),
          perm_news_publish: Boolean(payload.perm_news_publish),
          perm_users_manage: Boolean(payload.perm_users_manage),
        },
      });
      const created = normalizeGroup(raw);
      if (created) {
        runInAction(() => {
          this.groups = [...this.groups.filter((g) => g.id !== created.id), created].sort(
            (a, b) => a.name.localeCompare(b.name, 'ru'),
          );
        });
      } else {
        await this.loadGroups();
      }
      return { group: created, error: null };
    } catch (err) {
      return {
        group: null,
        error: mapGroupError(err, 'Не удалось создать группу.'),
      };
    } finally {
      runInAction(() => {
        this.savingGroup = false;
      });
    }
  }

  async updateGroup(
    groupId: number,
    payload: UpdateGroupPayload,
  ): Promise<{ group: UserGroup | null; error: string | null }> {
    const body: Record<string, unknown> = {};
    if (payload.name !== undefined) {
      const trimmed = payload.name.trim();
      if (!trimmed || trimmed.length > 255) {
        return {
          group: null,
          error: 'Название группы должно содержать от 1 до 255 символов.',
        };
      }
      body.name = trimmed;
    }
    if (payload.perm_files_upload !== undefined) {
      body.perm_files_upload = Boolean(payload.perm_files_upload);
    }
    if (payload.perm_news_publish !== undefined) {
      body.perm_news_publish = Boolean(payload.perm_news_publish);
    }
    if (payload.perm_users_manage !== undefined) {
      body.perm_users_manage = Boolean(payload.perm_users_manage);
    }

    runInAction(() => {
      this.updatingGroupIds = { ...this.updatingGroupIds, [groupId]: true };
    });

    try {
      const raw = await apiClient.request<unknown>(
        `/users/groups/${encodeURIComponent(String(groupId))}`,
        {
          method: 'PATCH',
          body,
        },
      );
      const updated = normalizeGroup(raw);
      if (updated) {
        runInAction(() => {
          this.groups = this.groups
            .map((g) => (g.id === updated.id ? updated : g))
            .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
          this.users = this.users.map((u) =>
            u.group_id === updated.id ? { ...u, group: updated } : u,
          );
        });
      } else {
        await this.loadAdminDirectory();
      }

      const currentGroupId = this.callbacks.getCurrentGroupId?.();
      if (currentGroupId !== null && currentGroupId !== undefined && currentGroupId === groupId) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }

      return { group: updated, error: null };
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }
      return {
        group: null,
        error: mapGroupError(err, 'Не удалось обновить группу.'),
      };
    } finally {
      runInAction(() => {
        const next = { ...this.updatingGroupIds };
        delete next[groupId];
        this.updatingGroupIds = next;
      });
    }
  }

  async deleteGroup(groupId: number): Promise<string | null> {
    runInAction(() => {
      this.updatingGroupIds = { ...this.updatingGroupIds, [groupId]: true };
    });

    const currentGroupId = this.callbacks.getCurrentGroupId?.();

    try {
      await apiClient.request<void>(
        `/users/groups/${encodeURIComponent(String(groupId))}`,
        {
          method: 'DELETE',
          responseType: 'void',
        },
      );

      // Per spec: refresh both groups and users after group deletion
      await Promise.all([this.loadGroups(), this.loadUsers()]);

      if (currentGroupId !== null && currentGroupId !== undefined && currentGroupId === groupId) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }

      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }
      return mapGroupError(err, 'Не удалось удалить группу.');
    } finally {
      runInAction(() => {
        const next = { ...this.updatingGroupIds };
        delete next[groupId];
        this.updatingGroupIds = next;
      });
    }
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

  /**
   * Legacy endpoint for users with effective perm_users_manage (non-superuser).
   * Updates personal flags only.
   */
  async updateUserPermissions(
    userId: string,
    permissions: UserPermissionFlags,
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

      const currentUserId = this.callbacks.getCurrentUserId?.();
      if (currentUserId !== null && currentUserId !== undefined && String(currentUserId) === trimmedId) {
        await this.callbacks.onCurrentPermissionsChanged?.();
      }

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
