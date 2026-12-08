import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Activity, RefreshCw, Shield, SlidersHorizontal, Users } from 'lucide-react';
import {
  Alert,
  Button,
  Divider,
  EmptyState,
  Input,
  PageHeader,
  SegmentedTabs,
  SideDrawer,
  Surface,
  Switch,
  Table,
  useToast,
} from '@dmc-ui';
import type { TableColumn } from '@dmc-ui';
import { useStores } from '../stores/RootStore';
import type { ActivityRecord, UserPermissions, UserRecord } from '../types/api';
import { formatDateTime } from '../utils/format';

export const AdminView: React.FC = observer(() => {
  const { adminStore } = useStores();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'activity' | 'permissions'>('activity');
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);

  useEffect(() => {
    void adminStore.loadAll();
  }, [adminStore]);

  const openPermissionEditor = useCallback((user?: UserRecord) => {
    setEditingUser(user ?? null);
    setPermModalOpen(true);
  }, []);

  const activityColumns: TableColumn<ActivityRecord>[] = useMemo(
    () => [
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
        width: '200px',
        render: (row) => (
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] truncate">
              {row.user_name ?? `ID ${row.user_id}`}
            </div>
            {row.user_name ? (
              <div className="font-mono text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
                ID {row.user_id}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: 'action',
        header: 'Действие',
        width: '200px',
        render: (row) => (
          <span className="font-mono text-xs font-medium text-[var(--dmc-color-title)]">
            {row.action}
          </span>
        ),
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
    ],
    [],
  );

  const userColumns: TableColumn<UserRecord>[] = useMemo(
    () => [
      {
        key: 'id',
        header: 'ID',
        width: '110px',
        render: (row) => (
          <span className="font-mono text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
            {row.id}
          </span>
        ),
      },
      {
        key: 'name',
        header: 'Сотрудник',
        render: (row) => (
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] truncate">
              {row.name ?? `Пользователь #${row.id}`}
            </div>
            {row.email ? (
              <div className="text-xs text-[var(--dmc-color-text-secondary)] truncate">
                {row.email}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: 'perms',
        header: 'Выданные права',
        render: (row) => {
          const active: string[] = [];
          if (row.permissions?.perm_files_upload) active.push('Файлы');
          if (row.permissions?.perm_news_publish) active.push('Новости');
          if (row.permissions?.perm_users_manage) active.push('Администрирование');
          return (
            <span className="text-xs text-[var(--dmc-color-text-secondary)]">
              {active.length > 0 ? active.join(' · ') : 'Только чтение'}
            </span>
          );
        },
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: '150px',
        render: (row) => (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            onClick={() => openPermissionEditor(row)}
          >
            Права
          </Button>
        ),
      },
    ],
    [openPermissionEditor],
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Администрирование"
        description="Управление правами доступа сотрудников и журнал событий безопасности."
        actions={
          <div className="flex items-center gap-2.5">
            <SegmentedTabs
              value={tab}
              onChange={(k) => setTab(k as 'activity' | 'permissions')}
              options={[
                {
                  key: 'activity',
                  label: 'Журнал действий',
                  icon: <Activity className="w-3.5 h-3.5" />,
                },
                {
                  key: 'permissions',
                  label: 'Права пользователей',
                  icon: <Shield className="w-3.5 h-3.5" />,
                },
              ]}
            />
          </div>
        }
      />

      {adminStore.error ? <Alert variant="error" message={adminStore.error} /> : null}

      {tab === 'activity' ? (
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
      ) : (
        <Surface>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--dmc-color-title)]">
                Управление флагами доступа
              </h2>
              <p className="text-xs text-[var(--dmc-color-text-secondary)] mt-0.5">
                Назначайте права на загрузку файлов, публикацию новостей и администрирование.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              onClick={() => openPermissionEditor()}
            >
              Выдать права по ID
            </Button>
          </div>

          <Divider />

          <Table
            columns={userColumns}
            data={adminStore.discoveredUsers}
            rowKey={(row) => row.id}
            loading={adminStore.loadingUsers}
            emptyState={
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title="Список пользователей пуст"
                description="Вы можете назначить права напрямую по идентификатору пользователя."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openPermissionEditor()}
                  >
                    Выдать права по ID
                  </Button>
                }
              />
            }
          />
        </Surface>
      )}

      <PermissionEditorModal
        open={permModalOpen}
        user={editingUser}
        saving={adminStore.savingPermissions}
        onClose={() => setPermModalOpen(false)}
        onSubmit={async (userId, perms) => {
          const err = await adminStore.updateUserPermissions(userId, perms);
          if (!err) {
            setPermModalOpen(false);
            pushToast({
              variant: 'success',
              title: 'Права доступа обновлены',
              description: `Пользователь #${userId.trim()}`,
            });
          }
          return err;
        }}
      />
    </div>
  );
});

const PermissionEditorModal: React.FC<{
  open: boolean;
  user: UserRecord | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (userId: string, perms: UserPermissions) => Promise<string | null>;
}> = ({ open, user, saving, onClose, onSubmit }) => {
  const [targetUserId, setTargetUserId] = useState('');
  const [permFilesUpload, setPermFilesUpload] = useState(false);
  const [permNewsPublish, setPermNewsPublish] = useState(false);
  const [permUsersManage, setPermUsersManage] = useState(false);
  const [permError, setPermError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPermError(null);
      setTargetUserId(user?.id ?? '');
      setPermFilesUpload(Boolean(user?.permissions?.perm_files_upload));
      setPermNewsPublish(Boolean(user?.permissions?.perm_news_publish));
      setPermUsersManage(Boolean(user?.permissions?.perm_users_manage));
    }
  }, [open, user]);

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
      title="Настройка прав пользователя"
      description={
        user?.name
          ? `${user.name} (ID ${targetUserId})`
          : 'Укажите идентификатор пользователя и выберите разрешённые действия.'
      }
      width="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="permissions-form" variant="primary" loading={saving}>
            Сохранить права
          </Button>
        </>
      }
    >
      <form id="permissions-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {permError ? <Alert variant="error" message={permError} /> : null}

        <Input
          label="ID пользователя"
          placeholder="Например, 15"
          value={targetUserId}
          onChange={(e) => setTargetUserId(e.target.value)}
          disabled={Boolean(user?.name)}
        />

        <Divider />

        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                Работа с файлами и папками
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                perm_files_upload — создание/переименование/удаление папок, загрузка и удаление файлов.
              </p>
            </div>
            <Switch
              checked={permFilesUpload}
              onChange={setPermFilesUpload}
            />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                Публикация новостей
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                perm_news_publish — создание и редактирование корпоративных новостей.
              </p>
            </div>
            <Switch
              checked={permNewsPublish}
              onChange={setPermNewsPublish}
            />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
                Администрирование
              </div>
              <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
                perm_users_manage — управление правами других пользователей и просмотр журнала действий.
              </p>
            </div>
            <Switch
              checked={permUsersManage}
              onChange={setPermUsersManage}
            />
          </div>
        </div>
      </form>
    </SideDrawer>
  );
};
