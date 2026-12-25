import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import {
  Activity,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import {
  Alert,
  Button,
  ConfirmDialog,
  Divider,
  EmptyState,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SegmentedTabs,
  Select,
  SideDrawer,
  Surface,
  Switch,
  Table,
  useToast,
} from '@dmc-ui';
import type { TableColumn } from '@dmc-ui';
import {
  getEffectiveUserPermissions,
  getUserDisplayName,
  getUserInitials,
} from '../stores/AdminStore';
import { useStores } from '../stores/RootStore';
import type {
  ActivityRecord,
  AdminUserRecord,
  UserGroup,
  UserPermissionFlags,
} from '../types/api';
import { formatDateTime } from '../utils/format';

type AdminTab = 'employees' | 'groups' | 'activity' | 'legacy-permissions';

// Группы временно скрыты из UI, вся логика сохранена
const SHOW_GROUPS_UI = false;

const PERM_META: Array<{
  key: keyof UserPermissionFlags;
  shortLabel: string;
  title: string;
  description: string;
}> = [
  {
    key: 'perm_files_upload',
    shortLabel: 'Файлы',
    title: 'Загрузка файлов',
    description:
      'Загрузка файлов — создание, переименование, перенос и удаление папок и файлов.',
  },
  {
    key: 'perm_news_publish',
    shortLabel: 'Новости',
    title: 'Публикация новостей',
    description:
      'Публикация новостей — создание, редактирование и удаление новостей, тегов и версий ПО.',
  },
  {
    key: 'perm_users_manage',
    shortLabel: 'Управление',
    title: 'Менять права сотрудникам',
    description:
      'Менять права сотрудникам — просмотр журнала действий и точечная выдача личных прав.',
  },
];

type ActionTone = 'delete' | 'create' | 'update' | 'download' | 'login' | 'logout' | 'neutral';

const ACTION_META: Record<string, { label: string; tone: ActionTone }> = {
  'group.delete': { label: 'Удалено: группа', tone: 'delete' },
  'group.create': { label: 'Добавлено: группа', tone: 'create' },
  'group.update': { label: 'Обновлено: группа', tone: 'update' },
  'folder.create': { label: 'Добавлено: папка', tone: 'create' },
  'folder.update': { label: 'Обновлено: папка', tone: 'update' },
  'folder.rename': { label: 'Переименовано: папка', tone: 'update' },
  'folder.move': { label: 'Перемещено: папка', tone: 'update' },
  'folder.delete': { label: 'Удалено: папка', tone: 'delete' },
  'auth.login': { label: 'Вход', tone: 'login' },
  'auth.logout': { label: 'Выход', tone: 'logout' },
  'file.upload': { label: 'Загружен: файл', tone: 'create' },
  'file.download': { label: 'Скачан: файл', tone: 'download' },
  'file.update': { label: 'Обновлено: файл', tone: 'update' },
  'file.rename': { label: 'Переименовано: файл', tone: 'update' },
  'file.move': { label: 'Перемещено: файл', tone: 'update' },
  'file.delete': { label: 'Удалено: файл', tone: 'delete' },
  'news.create': { label: 'Добавлено: новость', tone: 'create' },
  'news.update': { label: 'Обновил: новость', tone: 'update' },
  'news.delete': { label: 'Удалено: новость', tone: 'delete' },
  'news_tag.create': { label: 'Добавлено: новостной тег', tone: 'create' },
  'news_tag.update': { label: 'Обновлено: новостной тег', tone: 'update' },
  'news_tag.delete': { label: 'Удалено: новостной тег', tone: 'delete' },
  'news_version.create': { label: 'Добавлено: версия ПО', tone: 'create' },
  'news_version.update': { label: 'Обновлено: версия ПО', tone: 'update' },
  'news_version.delete': { label: 'Удалено: версия ПО', tone: 'delete' },
  'user.update': { label: 'Обновлено: пользователь', tone: 'update' },
  'user.permissions.update': { label: 'Обновлено: права пользователя', tone: 'update' },
  'permissions.update': { label: 'Обновлено: права пользователя', tone: 'update' },
};

const ACTION_TONE_CLASS: Record<ActionTone, string> = {
  delete: 'bg-[#df2727]/15 text-[#ef4444] border-[#df2727]/30',
  create: 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/30',
  update: 'bg-[#2196f3]/15 text-[#42a5f5] border-[#2196f3]/30',
  download: 'bg-[#06b6d4]/15 text-[#22d3ee] border-[#06b6d4]/30',
  login: 'bg-[#8b5cf6]/15 text-[#a78bfa] border-[#8b5cf6]/30',
  logout: 'bg-[var(--dmc-color-border)]/40 text-[var(--dmc-color-text-secondary)] border-[var(--dmc-color-border)]',
  neutral: 'bg-[var(--dmc-color-surface-subtle)] text-[var(--dmc-color-text-secondary)] border-[var(--dmc-color-border)]',
};

function getActionMeta(action: string): { label: string; tone: ActionTone } {
  const key = action.trim().toLowerCase();
  if (ACTION_META[key]) return ACTION_META[key];
  if (key.includes('delete') || key.includes('remove')) {
    return { label: action, tone: 'delete' };
  }
  if (key.includes('create') || key.includes('upload')) {
    return { label: action, tone: 'create' };
  }
  if (key.includes('update') || key.includes('edit') || key.includes('rename') || key.includes('move')) {
    return { label: action, tone: 'update' };
  }
  if (key.includes('download')) {
    return { label: action, tone: 'download' };
  }
  if (key.includes('login')) {
    return { label: action, tone: 'login' };
  }
  if (key.includes('logout')) {
    return { label: action, tone: 'logout' };
  }
  return { label: action, tone: 'neutral' };
}

function getUserFullNameLastFirst(user: Pick<AdminUserRecord, 'id' | 'name' | 'last_name'>): string {
  const full = [user.last_name, user.name]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return full || `Пользователь #${user.id}`;
}

const PhotoLightbox: React.FC<{
  open: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}> = ({ open, src, alt, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть фото"
        className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={src}
        alt={alt}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[92vw] max-h-[90vh] w-auto h-auto rounded-[10px] object-contain shadow-2xl"
      />
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
};

const UserAvatar: React.FC<{
  user: AdminUserRecord;
  size?: 'sm' | 'md';
  onPreviewPhoto?: (src: string, alt: string) => void;
}> = ({ user, size = 'sm', onPreviewPhoto }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = size === 'md' ? 'h-12 w-12 text-sm' : 'h-8 w-8 text-[11px]';
  const displayName = getUserDisplayName(user);

  if (user.personal_photo && !imgFailed) {
    if (onPreviewPhoto) {
      return (
        <button
          type="button"
          onClick={() => onPreviewPhoto(user.personal_photo!, displayName)}
          title="Увеличить фото"
          className={`${sizeClass} rounded-full overflow-hidden shrink-0 border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] hover:ring-2 hover:ring-[#2196f3]/60 transition-all cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2196f3]`}
        >
          <img
            src={user.personal_photo}
            alt={displayName}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        </button>
      );
    }

    return (
      <img
        src={user.personal_photo}
        alt={displayName}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} inline-flex items-center justify-center rounded-full bg-[#2196f3]/15 font-semibold text-[#42a5f5] shrink-0`}
    >
      {getUserInitials(user)}
    </span>
  );
};

export const AdminView: React.FC = observer(() => {
  const { authStore, adminStore } = useStores();
  const { pushToast } = useToast();

  const isSuperuser = authStore.isSuperuser;
  const canManageUsers = authStore.canManageUsers;

  const availableTabs = useMemo(() => {
    const tabs: Array<{ key: AdminTab; label: string; icon: React.ReactNode }> = [];
    if (isSuperuser) {
      tabs.push({
        key: 'employees',
        label: 'Сотрудники',
        icon: <Users className="w-3.5 h-3.5" />,
      });
      if (SHOW_GROUPS_UI) {
        tabs.push({
          key: 'groups',
          label: 'Группы',
          icon: <UsersRound className="w-3.5 h-3.5" />,
        });
      }
    }
    if (canManageUsers) {
      tabs.push({
        key: 'activity',
        label: 'Журнал действий',
        icon: <Activity className="w-3.5 h-3.5" />,
      });
    }
    if (canManageUsers && !isSuperuser) {
      tabs.push({
        key: 'legacy-permissions',
        label: 'Личные права',
        icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
      });
    }
    return tabs;
  }, [isSuperuser, canManageUsers]);

  const [tab, setTab] = useState<AdminTab>(() =>
    isSuperuser ? 'employees' : 'activity',
  );
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<UserGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<UserGroup | null>(null);

  const [legacyPermOpen, setLegacyPermOpen] = useState(false);

  // Keep active tab valid if permissions change dynamically
  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.key === tab)) {
      setTab(availableTabs[0].key);
    }
  }, [availableTabs, tab]);

  // Load directory when superuser opens admin panel
  useEffect(() => {
    if (isSuperuser) {
      void adminStore.loadAdminDirectory();
    }
  }, [adminStore, isSuperuser]);

  // Load activity log when switching to activity tab
  useEffect(() => {
    if (tab === 'activity' && canManageUsers) {
      void adminStore.loadActivity();
    }
  }, [adminStore, tab, canManageUsers]);

  const selectedUser = useMemo(
    () =>
      selectedUserId !== null
        ? adminStore.users.find((u) => u.id === selectedUserId) ?? null
        : null,
    [adminStore.users, selectedUserId],
  );

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return adminStore.users;
    return adminStore.users.filter((u) => {
      const fullName = `${u.name} ${u.last_name}`.toLowerCase();
      const groupName = (u.group?.name ?? '').toLowerCase();
      return (
        fullName.includes(q) ||
        groupName.includes(q) ||
        String(u.id).includes(q)
      );
    });
  }, [adminStore.users, employeeSearch]);

  const groupSelectOptions = useMemo(
    () => [
      { value: '', label: 'Без группы' },
      ...adminStore.groups.map((g) => ({ value: String(g.id), label: g.name })),
    ],
    [adminStore.groups],
  );

  const handleInlineUserFlag = useCallback(
    async (
      user: AdminUserRecord,
      flag: keyof UserPermissionFlags,
      value: boolean,
    ) => {
      const { error } = await adminStore.updateUser(user.id, { [flag]: value });
      if (error) {
        pushToast({ variant: 'error', title: 'Не удалось обновить право', description: error });
        return;
      }
      const label = PERM_META.find((p) => p.key === flag)?.title ?? flag;
      pushToast({
        variant: 'success',
        title: 'Право обновлено',
        description: `${getUserDisplayName(user)}: ${label} = ${value ? 'вкл' : 'выкл'}`,
      });
    },
    [adminStore, pushToast],
  );

  const handleInlineUserGroup = useCallback(
    async (user: AdminUserRecord, groupValue: string) => {
      const nextGroupId = groupValue === '' ? null : Number(groupValue);
      const { error } = await adminStore.updateUser(user.id, {
        group_id: nextGroupId,
      });
      if (error) {
        pushToast({
          variant: 'error',
          title: 'Не удалось сменить группу',
          description: error,
        });
        return;
      }
      const groupName =
        nextGroupId === null
          ? 'Без группы'
          : (adminStore.groups.find((g) => g.id === nextGroupId)?.name ?? `Группа #${nextGroupId}`);
      pushToast({
        variant: 'success',
        title: 'Группа обновлена',
        description: `${getUserDisplayName(user)} → ${groupName}`,
      });
    },
    [adminStore, pushToast],
  );

  const handleInlineGroupFlag = useCallback(
    async (
      group: UserGroup,
      flag: keyof UserPermissionFlags,
      value: boolean,
    ) => {
      const { error } = await adminStore.updateGroup(group.id, { [flag]: value });
      if (error) {
        pushToast({
          variant: 'error',
          title: 'Не удалось обновить группу',
          description: error,
        });
        return;
      }
      const label = PERM_META.find((p) => p.key === flag)?.title ?? flag;
      pushToast({
        variant: 'success',
        title: 'Флаг группы обновлён',
        description: `«${group.name}»: ${label} = ${value ? 'вкл' : 'выкл'}`,
      });
    },
    [adminStore, pushToast],
  );

  const employeeColumns: TableColumn<AdminUserRecord>[] = useMemo(
    () => [
      {
        key: 'employee',
        header: 'Сотрудник',
        width: '250px',
        render: (row) => (
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar user={row} />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setSelectedUserId(row.id)}
                className="text-left text-[14px] font-medium text-[var(--dmc-color-text-primary)] hover:text-[#42a5f5] transition-colors truncate block max-w-full cursor-pointer"
              >
                {getUserDisplayName(row)}
              </button>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className="font-mono text-[11px] text-[var(--dmc-color-text-secondary)] tabular-nums">
                  ID {row.id}
                </span>
                {row.is_superuser ? (
                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#2196f3]/15 text-[#42a5f5]">
                    <ShieldCheck className="w-3 h-3" />
                    Суперьюзер
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ),
      },
      ...(SHOW_GROUPS_UI
        ? [
            {
              key: 'group',
              header: 'Группа',
              width: '210px',
              render: (row: AdminUserRecord) => {
                const isBusy = adminStore.isUpdatingUser(row.id);
                return (
                  <div className="w-full max-w-[195px]" onClick={(e) => e.stopPropagation()}>
                    <Select
                      selectSize="sm"
                      aria-label={`Группа для ${getUserDisplayName(row)}`}
                      value={row.group_id !== null ? String(row.group_id) : ''}
                      disabled={isBusy || adminStore.loadingGroups}
                      onChange={(e) => void handleInlineUserGroup(row, e.target.value)}
                      options={groupSelectOptions}
                    />
                  </div>
                );
              },
            },
          ]
        : []),
      ...PERM_META.map(
        (perm): TableColumn<AdminUserRecord> => ({
          key: perm.key,
          header: perm.title,
          width: '175px',
          render: (row) => {
            const isBusy = adminStore.isUpdatingUser(row.id);
            const personal = row[perm.key];
            const fromGroup = Boolean(row.group?.[perm.key]);
            const sourceHint = row.is_superuser
              ? 'от суперьюзера'
              : fromGroup
                ? 'от группы'
                : null;

            return (
              <div
                className="flex flex-col items-start gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                <Switch
                  checked={personal}
                  disabled={isBusy}
                  aria-label={`${perm.title} (личный флаг) для ${getUserDisplayName(row)}`}
                  onChange={(next) => void handleInlineUserFlag(row, perm.key, next)}
                />
                {sourceHint ? (
                  <span className="text-[10px] text-[#42a5f5] leading-none">
                    {sourceHint}
                  </span>
                ) : null}
              </div>
            );
          },
        }),
      ),
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: '120px',
        render: (row) => (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<UserCog className="w-3.5 h-3.5" />}
            onClick={() => setSelectedUserId(row.id)}
          >
            Карточка
          </Button>
        ),
      },
    ],
    [adminStore, groupSelectOptions, handleInlineUserFlag, handleInlineUserGroup],
  );

  const groupColumns: TableColumn<UserGroup>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Название группы',
        render: (row) => (
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] truncate">
              {row.name}
            </div>
            <div className="text-[11px] text-[var(--dmc-color-text-secondary)] tabular-nums mt-0.5">
              Участников: {adminStore.getMemberCount(row.id)}
            </div>
          </div>
        ),
      },
      ...PERM_META.map(
        (perm): TableColumn<UserGroup> => ({
          key: perm.key,
          header: perm.title,
          width: '175px',
          render: (row) => {
            const isBusy = adminStore.isUpdatingGroup(row.id);
            return (
              <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
                <Switch
                  checked={row[perm.key]}
                  disabled={isBusy}
                  aria-label={`${perm.title} для группы ${row.name}`}
                  onChange={(next) => void handleInlineGroupFlag(row, perm.key, next)}
                />
              </div>
            );
          },
        }),
      ),
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: '120px',
        render: (row) => (
          <div className="flex items-center justify-end gap-1">
            <IconButton
              label={`Редактировать «${row.name}»`}
              variant="ghost"
              size="sm"
              disabled={adminStore.isUpdatingGroup(row.id)}
              onClick={() => {
                setEditingGroup(row);
                setGroupModalOpen(true);
              }}
            >
              <Pencil className="w-4 h-4" />
            </IconButton>
            <IconButton
              label={`Удалить «${row.name}»`}
              variant="ghost"
              size="sm"
              disabled={adminStore.isUpdatingGroup(row.id)}
              onClick={() => setDeletingGroup(row)}
            >
              <Trash2 className="w-4 h-4 text-[#df2727]" />
            </IconButton>
          </div>
        ),
      },
    ],
    [adminStore, handleInlineGroupFlag],
  );

  const activityColumns: TableColumn<ActivityRecord>[] = useMemo(() => {
    const usersById = new Map<string, AdminUserRecord>();
    for (const u of adminStore.users) {
      usersById.set(String(u.id), u);
    }

    return [
      {
        key: 'created_at',
        header: 'Дата и время',
        width: '170px',
        render: (row) => (
          <span className="font-mono text-xs text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
            {formatDateTime(row.created_at)}
          </span>
        ),
      },
      {
        key: 'user',
        header: 'Пользователь',
        width: '240px',
        render: (row) => {
          const matchedUser = usersById.get(row.user_id);
          const title = matchedUser
            ? getUserFullNameLastFirst(matchedUser)
            : row.user_name && row.user_name.trim() !== row.user_id
              ? row.user_name.trim()
              : `Пользователь #${row.user_id}`;
          const metaParts: string[] = [];
          if (row.user_id) metaParts.push(`ID ${row.user_id}`);
          if (matchedUser?.group?.name) metaParts.push(matchedUser.group.name);

          return (
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] truncate">
                {title}
              </div>
              <div className="text-xs text-[var(--dmc-color-text-secondary)] truncate tabular-nums">
                {metaParts.join(' · ') || '—'}
              </div>
            </div>
          );
        },
      },
      {
        key: 'action',
        header: 'Действие',
        width: '230px',
        render: (row) => {
          const meta = getActionMeta(row.action);
          return (
            <div className="flex flex-col items-start gap-0.5">
              <span
                title={row.action}
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${ACTION_TONE_CLASS[meta.tone]}`}
              >
                {meta.label}
              </span>
              {meta.label !== row.action ? (
                <span className="font-mono text-[10px] text-[var(--dmc-color-text-secondary)]/80">
                  {row.action}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        key: 'details',
        header: 'Объект / детали',
        render: (row) => (
          <span className="text-xs text-[var(--dmc-color-text-secondary)] break-words">
            {[row.target, row.details].filter(Boolean).join(' · ') || '—'}
          </span>
        ),
      },
    ];
  }, [adminStore.users]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Админ панель"
        description={
          isSuperuser
            ? SHOW_GROUPS_UI
              ? 'Управление сотрудниками, группами доступа и журналом событий.'
              : 'Управление сотрудниками и журналом событий.'
            : 'Журнал событий безопасности и точечная выдача личных прав.'
        }
        actions={
          availableTabs.length > 1 ? (
            <SegmentedTabs
              value={tab}
              onChange={(k) => setTab(k as AdminTab)}
              options={availableTabs}
            />
          ) : undefined
        }
      />

      {adminStore.adminError && (tab === 'employees' || tab === 'groups') ? (
        <Alert variant="error" message={adminStore.adminError} />
      ) : null}
      {adminStore.error && tab === 'activity' ? (
        <Alert variant="error" message={adminStore.error} />
      ) : null}

      {tab === 'employees' && isSuperuser ? (
        <Surface>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-[var(--dmc-color-title)]">
                Сотрудники
              </h2>
              <p className="text-xs text-[var(--dmc-color-text-secondary)] mt-0.5">
                {SHOW_GROUPS_UI ? (
                  <>
                    Переключатели управляют <strong>личными</strong> правами. Итоговый доступ
                    складывается из суперьюзера, группы и личных флагов.
                  </>
                ) : (
                  <>
                    Переключатели управляют <strong>личными</strong> правами. Итоговый доступ
                    складывается из суперьюзера и личных флагов.
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="w-full sm:w-64">
                <Input
                  inputSize="sm"
                  placeholder={SHOW_GROUPS_UI ? 'Поиск по имени, ID или группе…' : 'Поиск по имени или ID…'}
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  leftIcon={<Search className="w-3.5 h-3.5" />}
                />
              </div>
              <IconButton
                label="Обновить список сотрудников"
                variant="secondary"
                size="sm"
                disabled={adminStore.loadingUsers || adminStore.loadingGroups}
                onClick={() => void adminStore.loadAdminDirectory()}
              >
                <RefreshCw
                  className={`w-4 h-4 ${
                    adminStore.loadingUsers || adminStore.loadingGroups ? 'animate-spin' : ''
                  }`}
                />
              </IconButton>
            </div>
          </div>

          <Divider />

          <Table
            columns={employeeColumns}
            data={filteredEmployees}
            rowKey={(row) => String(row.id)}
            loading={adminStore.loadingUsers && adminStore.users.length === 0}
            emptyState={
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title={
                  employeeSearch.trim()
                    ? 'Сотрудники не найдены'
                    : 'Список сотрудников пуст'
                }
                description={
                  employeeSearch.trim()
                    ? 'Попробуйте изменить поисковый запрос.'
                    : 'Сотрудники появятся здесь после первого входа через Битрикс24.'
                }
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() => void adminStore.loadAdminDirectory()}
                  >
                    Обновить
                  </Button>
                }
              />
            }
          />
        </Surface>
      ) : null}

      {tab === 'groups' && isSuperuser ? (
        <Surface>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-[var(--dmc-color-title)]">
                Список групп
              </h2>
              <p className="text-xs text-[var(--dmc-color-text-secondary)] mt-0.5">
                Группа — именованный набор прав. Назначение группы не перезаписывает личные
                флаги сотрудников.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                label="Обновить список групп"
                variant="secondary"
                size="sm"
                disabled={adminStore.loadingGroups}
                onClick={() => void adminStore.loadGroups()}
              >
                <RefreshCw
                  className={`w-4 h-4 ${adminStore.loadingGroups ? 'animate-spin' : ''}`}
                />
              </IconButton>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setEditingGroup(null);
                  setGroupModalOpen(true);
                }}
              >
                Добавить группу
              </Button>
            </div>
          </div>

          <Divider />

          <Table
            columns={groupColumns}
            data={adminStore.groups}
            rowKey={(row) => String(row.id)}
            loading={adminStore.loadingGroups && adminStore.groups.length === 0}
            emptyState={
              <EmptyState
                icon={<UsersRound className="w-5 h-5" />}
                title="Групп пока нет"
                description="Создайте первую группу, чтобы удобно назначать права сотрудникам."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus className="w-4 h-4" />}
                    onClick={() => {
                      setEditingGroup(null);
                      setGroupModalOpen(true);
                    }}
                  >
                    Добавить группу
                  </Button>
                }
              />
            }
          />
        </Surface>
      ) : null}

      {tab === 'activity' && canManageUsers ? (
        <Surface>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void adminStore.loadActivity();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 bg-[var(--dmc-color-surface)] items-end"
          >
            <Input
              label="ID пользователя"
              inputSize="sm"
              placeholder="Например, 42"
              value={adminStore.filters.user_id}
              onChange={(e) => adminStore.setFilter('user_id', e.target.value)}
            />
            <Input
              label="Действие"
              inputSize="sm"
              placeholder="Например, file.upload"
              value={adminStore.filters.action}
              onChange={(e) => adminStore.setFilter('action', e.target.value)}
            />
            <Input
              label="С даты (from)"
              inputSize="sm"
              type="date"
              value={adminStore.filters.from}
              onChange={(e) => adminStore.setFilter('from', e.target.value)}
            />
            <Input
              label="По дату (to)"
              inputSize="sm"
              type="date"
              value={adminStore.filters.to}
              onChange={(e) => adminStore.setFilter('to', e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={adminStore.loadingActivity}
                className="flex-1"
              >
                Фильтр
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  adminStore.resetFilters();
                  void adminStore.loadActivity();
                }}
              >
                Сброс
              </Button>
            </div>
          </form>

          <Divider />

          <Table
            columns={activityColumns}
            data={adminStore.activityLogs}
            rowKey={(row) => row.id}
            loading={adminStore.loadingActivity}
            emptyState={
              <EmptyState
                icon={<Activity className="w-5 h-5" />}
                title="Записей не найдено"
                description="Попробуйте изменить параметры фильтрации или обновить журнал."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() => void adminStore.loadActivity()}
                  >
                    Обновить
                  </Button>
                }
              />
            }
          />
        </Surface>
      ) : null}

      {tab === 'legacy-permissions' && canManageUsers && !isSuperuser ? (
        <Surface>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--dmc-color-title)]">
                Точечная выдача личных прав
              </h2>
              <p className="text-xs text-[var(--dmc-color-text-secondary)] mt-0.5">
                Изменяет только личные флаги сотрудника по его ID. Группу и роль суперьюзера не
                затрагивает.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              onClick={() => setLegacyPermOpen(true)}
            >
              Изменить права по ID
            </Button>
          </div>
        </Surface>
      ) : null}

      {isSuperuser ? (
        <>
          <EmployeeCardDrawer
            open={selectedUser !== null}
            user={selectedUser}
            groups={adminStore.groups}
            saving={selectedUser ? adminStore.isUpdatingUser(selectedUser.id) : false}
            canDemote={selectedUser ? adminStore.canDemoteSuperuser(selectedUser.id) : true}
            onClose={() => setSelectedUserId(null)}
            onSubmit={async (userId, payload) => {
              const { error } = await adminStore.updateUser(userId, payload);
              if (!error) {
                setSelectedUserId(null);
                pushToast({
                  variant: 'success',
                  title: 'Карточка сотрудника сохранена',
                });
              }
              return error;
            }}
          />

          <GroupModal
            open={groupModalOpen}
            group={editingGroup}
            saving={
              editingGroup
                ? adminStore.isUpdatingGroup(editingGroup.id)
                : adminStore.savingGroup
            }
            onClose={() => {
              setGroupModalOpen(false);
              setEditingGroup(null);
            }}
            onSubmit={async (payload) => {
              const res = editingGroup
                ? await adminStore.updateGroup(editingGroup.id, payload)
                : await adminStore.createGroup(payload);
              if (!res.error) {
                setGroupModalOpen(false);
                setEditingGroup(null);
                pushToast({
                  variant: 'success',
                  title: editingGroup ? 'Группа обновлена' : 'Группа создана',
                });
              }
              return res.error;
            }}
          />

          <ConfirmDialog
            open={deletingGroup !== null}
            title="Удалить группу?"
            description={
              deletingGroup
                ? `Группа «${deletingGroup.name}» будет удалена. У её участников (${adminStore.getMemberCount(deletingGroup.id)}) группа будет снята, но личные права и роль суперьюзера сохранятся.`
                : ''
            }
            confirmLabel="Удалить"
            danger
            loading={deletingGroup ? adminStore.isUpdatingGroup(deletingGroup.id) : false}
            onClose={() => setDeletingGroup(null)}
            onConfirm={async () => {
              if (!deletingGroup) return;
              const err = await adminStore.deleteGroup(deletingGroup.id);
              if (err) {
                pushToast({
                  variant: 'error',
                  title: 'Не удалось удалить группу',
                  description: err,
                });
              } else {
                pushToast({
                  variant: 'success',
                  title: 'Группа удалена',
                });
              }
              setDeletingGroup(null);
            }}
          />
        </>
      ) : null}

      {canManageUsers && !isSuperuser ? (
        <LegacyPermissionDrawer
          open={legacyPermOpen}
          saving={adminStore.savingPermissions}
          onClose={() => setLegacyPermOpen(false)}
          onSubmit={async (userId, perms) => {
            const err = await adminStore.updateUserPermissions(userId, perms);
            if (!err) {
              setLegacyPermOpen(false);
              pushToast({
                variant: 'success',
                title: 'Личные права обновлены',
                description: `Пользователь #${userId.trim()}`,
              });
            }
            return err;
          }}
        />
      ) : null}
    </div>
  );
});

const EmployeeCardDrawer: React.FC<{
  open: boolean;
  user: AdminUserRecord | null;
  groups: UserGroup[];
  saving: boolean;
  canDemote: boolean;
  onClose: () => void;
  onSubmit: (
    userId: number,
    payload: {
      is_superuser: boolean;
      group_id: number | null;
      perm_files_upload: boolean;
      perm_news_publish: boolean;
      perm_users_manage: boolean;
    },
  ) => Promise<string | null>;
}> = ({ open, user, groups, saving, canDemote, onClose, onSubmit }) => {
  const [isSuperuser, setIsSuperuser] = useState(false);
  const [groupIdStr, setGroupIdStr] = useState('');
  const [permFilesUpload, setPermFilesUpload] = useState(false);
  const [permNewsPublish, setPermNewsPublish] = useState(false);
  const [permUsersManage, setPermUsersManage] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    if (open && user) {
      setFormError(null);
      setIsSuperuser(user.is_superuser);
      setGroupIdStr(user.group_id !== null ? String(user.group_id) : '');
      setPermFilesUpload(user.perm_files_upload);
      setPermNewsPublish(user.perm_news_publish);
      setPermUsersManage(user.perm_users_manage);
    } else if (!open) {
      setPreviewPhoto(null);
    }
  }, [open, user]);

  const selectedGroup = useMemo(() => {
    if (!groupIdStr) return null;
    const id = Number(groupIdStr);
    return groups.find((g) => g.id === id) ?? null;
  }, [groupIdStr, groups]);

  const effectivePreview = useMemo(() => {
    if (!user) return null;
    return getEffectiveUserPermissions({
      ...user,
      is_superuser: isSuperuser,
      group_id: selectedGroup?.id ?? null,
      group: selectedGroup,
      perm_files_upload: permFilesUpload,
      perm_news_publish: permNewsPublish,
      perm_users_manage: permUsersManage,
    });
  }, [user, isSuperuser, selectedGroup, permFilesUpload, permNewsPublish, permUsersManage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    if (!isSuperuser && user.is_superuser && !canDemote) {
      setFormError('Нельзя снять роль суперьюзера у последнего суперьюзера в системе.');
      return;
    }
    const err = await onSubmit(user.id, {
      is_superuser: isSuperuser,
      group_id: groupIdStr === '' ? null : Number(groupIdStr),
      perm_files_upload: permFilesUpload,
      perm_news_publish: permNewsPublish,
      perm_users_manage: permUsersManage,
    });
    if (err) setFormError(err);
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title="Карточка сотрудника"
      description={user ? `${getUserDisplayName(user)} (ID ${user.id})` : undefined}
      width="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="employee-card-form" variant="primary" loading={saving}>
            Сохранить изменения
          </Button>
        </>
      }
    >
      {user ? (
        <form id="employee-card-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {formError ? <Alert variant="error" message={formError} /> : null}

          <div className="flex items-center gap-3.5">
            <UserAvatar
              user={user}
              size="md"
              onPreviewPhoto={(src, alt) => setPreviewPhoto({ src, alt })}
            />
            <div className="min-w-0">
              <div className="text-[16px] font-semibold text-[var(--dmc-color-text-primary)] truncate">
                {getUserDisplayName(user)}
              </div>
              <div className="text-xs text-[var(--dmc-color-text-secondary)] font-mono tabular-nums mt-0.5">
                ID {user.id}
              </div>
              {user.updated_at ? (
                <div className="text-[11px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                  Обновлён: {formatDateTime(user.updated_at)}
                </div>
              ) : null}
            </div>
          </div>

          <Divider />

          {/* Layer 1: Superuser */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dmc-color-text-secondary)]">
              1. Роль суперьюзера
            </div>
            <div className="flex items-start justify-between gap-3 rounded-[8px] border border-[var(--dmc-color-border)] p-3.5">
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#42a5f5]" />
                  Суперьюзер (is_superuser)
                </div>
                <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                  {SHOW_GROUPS_UI
                    ? 'Полный доступ ко всем операциям записи, сотрудникам и группам.'
                    : 'Полный доступ ко всем операциям записи и сотрудникам.'}
                </p>
                {user.is_superuser && !canDemote ? (
                  <p className="text-[11px] text-[#f59e0b] mt-1">
                    Это единственный суперьюзер — снять роль нельзя.
                  </p>
                ) : null}
              </div>
              <Switch
                checked={isSuperuser}
                disabled={user.is_superuser && !canDemote}
                onChange={setIsSuperuser}
              />
            </div>
          </div>

          {/* Layer 2: Group */}
          {SHOW_GROUPS_UI ? (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dmc-color-text-secondary)]">
                2. Группа и её права
              </div>
              <Select
                label="Группа сотрудника"
                value={groupIdStr}
                onChange={(e) => setGroupIdStr(e.target.value)}
                options={[
                  { value: '', label: 'Без группы' },
                  ...groups.map((g) => ({ value: String(g.id), label: g.name })),
                ]}
              />
              {selectedGroup ? (
                <div className="rounded-[8px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] p-3">
                  <div className="text-[12px] font-medium text-[var(--dmc-color-text-primary)] mb-2">
                    Флаги группы «{selectedGroup.name}»:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PERM_META.map((perm) => (
                      <span
                        key={perm.key}
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] ${
                          selectedGroup[perm.key]
                            ? 'bg-[#2196f3]/15 text-[#42a5f5] font-semibold'
                            : 'bg-[var(--dmc-color-border)]/40 text-[var(--dmc-color-text-secondary)]'
                        }`}
                      >
                        {perm.title}: {selectedGroup[perm.key] ? 'да' : 'нет'}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[12px] text-[var(--dmc-color-text-secondary)]">
                  Группа не назначена — права определяются ролью суперьюзера и личными флагами.
                </p>
              )}
            </div>
          ) : null}

          {/* Layer 3: Personal Flags */}
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dmc-color-text-secondary)]">
              {SHOW_GROUPS_UI ? '3. Личные права (хранимые)' : '2. Личные права (хранимые)'}
            </div>
            <div className="space-y-3 rounded-[8px] border border-[var(--dmc-color-border)] p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                    {PERM_META[0].title}
                  </div>
                  <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                    {PERM_META[0].description}
                  </p>
                </div>
                <Switch checked={permFilesUpload} onChange={setPermFilesUpload} />
              </div>

              <Divider />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                    {PERM_META[1].title}
                  </div>
                  <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                    {PERM_META[1].description}
                  </p>
                </div>
                <Switch checked={permNewsPublish} onChange={setPermNewsPublish} />
              </div>

              <Divider />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                    {PERM_META[2].title}
                  </div>
                  <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                    {PERM_META[2].description}
                  </p>
                </div>
                <Switch checked={permUsersManage} onChange={setPermUsersManage} />
              </div>
            </div>
          </div>

          {/* Effective access preview */}
          {effectivePreview ? (
            <div className="rounded-[8px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] p-3.5 space-y-2">
              <div className="text-[12px] font-semibold text-[var(--dmc-color-title)]">
                Итоговый доступ (эффективные права)
              </div>
              {isSuperuser ? (
                <p className="text-[12px] text-[#42a5f5] font-medium">
                  Суперьюзер — полный доступ ко всем разделам и администрированию.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {PERM_META.map((perm) => (
                    <span
                      key={perm.key}
                      className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                        effectivePreview[perm.key]
                          ? 'bg-[#22c55e]/15 text-[#22c55e]'
                          : 'bg-[var(--dmc-color-border)]/40 text-[var(--dmc-color-text-secondary)]'
                      }`}
                    >
                      {perm.shortLabel}: {effectivePreview[perm.key] ? 'разрешено' : 'только чтение'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </form>
      ) : null}
      <PhotoLightbox
        open={previewPhoto !== null}
        src={previewPhoto?.src ?? ''}
        alt={previewPhoto?.alt ?? ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </SideDrawer>
  );
};

const GroupModal: React.FC<{
  open: boolean;
  group: UserGroup | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    perm_files_upload: boolean;
    perm_news_publish: boolean;
    perm_users_manage: boolean;
  }) => Promise<string | null>;
}> = ({ open, group, saving, onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [permFilesUpload, setPermFilesUpload] = useState(false);
  const [permNewsPublish, setPermNewsPublish] = useState(false);
  const [permUsersManage, setPermUsersManage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setName(group?.name ?? '');
      setPermFilesUpload(Boolean(group?.perm_files_upload));
      setPermNewsPublish(Boolean(group?.perm_news_publish));
      setPermUsersManage(Boolean(group?.perm_users_manage));
    }
  }, [open, group]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Укажите название группы.');
      return;
    }
    const err = await onSubmit({
      name: trimmed,
      perm_files_upload: permFilesUpload,
      perm_news_publish: permNewsPublish,
      perm_users_manage: permUsersManage,
    });
    if (err) setError(err);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={group ? 'Редактирование группы' : 'Новая группа'}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="group-form" variant="primary" loading={saving}>
            {group ? 'Сохранить' : 'Создать группу'}
          </Button>
        </>
      }
    >
      <form id="group-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error ? <Alert variant="error" message={error} /> : null}

        <Input
          label="Название группы"
          placeholder="Например, Редакторы"
          value={name}
          maxLength={255}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />

        <Divider />

        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[0].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                {PERM_META[0].key}
              </p>
            </div>
            <Switch checked={permFilesUpload} onChange={setPermFilesUpload} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[1].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                {PERM_META[1].key}
              </p>
            </div>
            <Switch checked={permNewsPublish} onChange={setPermNewsPublish} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[2].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
                {PERM_META[2].key}
              </p>
            </div>
            <Switch checked={permUsersManage} onChange={setPermUsersManage} />
          </div>
        </div>
      </form>
    </Modal>
  );
};

const LegacyPermissionDrawer: React.FC<{
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (userId: string, perms: UserPermissionFlags) => Promise<string | null>;
}> = ({ open, saving, onClose, onSubmit }) => {
  const [targetUserId, setTargetUserId] = useState('');
  const [permFilesUpload, setPermFilesUpload] = useState(false);
  const [permNewsPublish, setPermNewsPublish] = useState(false);
  const [permUsersManage, setPermUsersManage] = useState(false);
  const [permError, setPermError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPermError(null);
      setTargetUserId('');
      setPermFilesUpload(false);
      setPermNewsPublish(false);
      setPermUsersManage(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPermError(null);
    const err = await onSubmit(targetUserId, {
      perm_files_upload: permFilesUpload,
      perm_news_publish: permNewsPublish,
      perm_users_manage: permUsersManage,
    });
    if (err) setPermError(err);
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title="Выдача личных прав"
      description="Укажите ID сотрудника и выберите личные флаги доступа."
      width="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="legacy-permissions-form" variant="primary" loading={saving}>
            Сохранить права
          </Button>
        </>
      }
    >
      <form
        id="legacy-permissions-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5"
      >
        {permError ? <Alert variant="error" message={permError} /> : null}

        <Input
          label="ID пользователя"
          placeholder="Например, 15"
          value={targetUserId}
          onChange={(e) => setTargetUserId(e.target.value)}
        />

        <Divider />

        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[0].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                {PERM_META[0].description}
              </p>
            </div>
            <Switch checked={permFilesUpload} onChange={setPermFilesUpload} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[1].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                {PERM_META[1].description}
              </p>
            </div>
            <Switch checked={permNewsPublish} onChange={setPermNewsPublish} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                {PERM_META[2].title}
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                {PERM_META[2].description}
              </p>
            </div>
            <Switch checked={permUsersManage} onChange={setPermUsersManage} />
          </div>
        </div>
      </form>
    </SideDrawer>
  );
};
