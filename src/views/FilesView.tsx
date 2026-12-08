import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  Download,
  Eye,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Alert,
  Breadcrumbs,
  Button,
  ConfirmDialog,
  Divider,
  DropdownMenu,
  EmptyState,
  FileDropzone,
  FilePreviewModal,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
  Surface,
  Table,
  useToast,
} from '@dmc-ui';
import type { DropdownMenuItem, SelectOption, TableColumn } from '@dmc-ui';
import { useStores } from '../stores/RootStore';
import type { FileItem, FolderItem } from '../types/api';
import type { UploadTreePayload } from '../utils/folderUpload';
import {
  formatBytes,
  formatDateTime,
  getFileFormatLabel,
  getPreviewKind,
} from '../utils/format';

type DirectoryRow =
  | { kind: 'folder'; id: string; item: FolderItem }
  | { kind: 'file'; id: string; item: FileItem };

export const FilesView: React.FC = observer(() => {
  const { authStore, filesStore } = useStores();
  const { pushToast } = useToast();
  const canWrite = authStore.canUploadFiles;

  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DirectoryRow | null>(null);
  const [moveTarget, setMoveTarget] = useState<DirectoryRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DirectoryRow | null>(null);
  const [previewTarget, setPreviewTarget] = useState<FileItem | null>(null);

  useEffect(() => {
    void filesStore.loadDirectory(filesStore.currentFolderId);
  }, [filesStore]);

  const rows: DirectoryRow[] = useMemo(() => {
    const folderRows: DirectoryRow[] = filesStore.filteredFolders.map((item) => ({
      kind: 'folder',
      id: `folder-${item.id}`,
      item,
    }));
    const fileRows: DirectoryRow[] = filesStore.filteredFiles.map((item) => ({
      kind: 'file',
      id: `file-${item.id}`,
      item,
    }));
    return [...folderRows, ...fileRows];
  }, [filesStore.filteredFolders, filesStore.filteredFiles]);

  const handleUpload = useCallback(
    async (selectedFiles: File[]) => {
      const { succeeded, errors } = await filesStore.uploadFiles(selectedFiles);
      if (succeeded > 0) {
        pushToast({
          variant: 'success',
          title: `Загружено файлов: ${succeeded}`,
        });
      }
      for (const msg of errors) {
        pushToast({
          variant: 'error',
          title: 'Ошибка загрузки файла',
          description: msg,
        });
      }
    },
    [filesStore, pushToast],
  );

  const handleUploadTree = useCallback(
    async (payload: UploadTreePayload) => {
      const result = await filesStore.uploadTree(payload);
      const summaryParts: string[] = [];
      if (result.foldersCreated > 0) {
        summaryParts.push(`создано папок: ${result.foldersCreated}`);
      }
      if (result.foldersReused > 0) {
        summaryParts.push(`существующих папок: ${result.foldersReused}`);
      }
      if (result.filesSucceeded > 0) {
        summaryParts.push(`загружено файлов: ${result.filesSucceeded}`);
      }
      if (result.filesSkipped > 0) {
        summaryParts.push(`пропущено дубликатов: ${result.filesSkipped}`);
      }

      if (result.filesSucceeded > 0 || result.foldersCreated > 0) {
        pushToast({
          variant: 'success',
          title:
            result.foldersCreated > 0 || result.foldersReused > 0
              ? 'Загрузка папки завершена'
              : `Загружено файлов: ${result.filesSucceeded}`,
          description: summaryParts.join(' · ') || undefined,
        });
      } else if (result.filesSkipped > 0 && result.errors.length === 0) {
        pushToast({
          variant: 'info',
          title: 'Новые файлы не добавлены',
          description:
            summaryParts.join(' · ') ||
            'Все выбранные файлы уже существуют в целевых папках.',
        });
      } else if (result.foldersReused > 0 && result.errors.length === 0) {
        pushToast({
          variant: 'info',
          title: 'Структура папок уже существует',
          description: summaryParts.join(' · '),
        });
      }

      const maxErrorToasts = 5;
      for (const msg of result.errors.slice(0, maxErrorToasts)) {
        pushToast({
          variant: 'error',
          title: 'Ошибка при загрузке',
          description: msg,
        });
      }
      if (result.errors.length > maxErrorToasts) {
        pushToast({
          variant: 'error',
          title: `И ещё ошибок: ${result.errors.length - maxErrorToasts}`,
          description: 'Проверьте имена файлов и права доступа.',
        });
      }
    },
    [filesStore, pushToast],
  );

  const openMoveDialog = useCallback(
    (row: DirectoryRow) => {
      setMoveTarget(row);
      void filesStore.loadMoveTargets();
    },
    [filesStore],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const err =
      deleteTarget.kind === 'folder'
        ? await filesStore.deleteFolder(deleteTarget.item.id)
        : await filesStore.deleteFile(deleteTarget.item.id);

    if (err) {
      pushToast({
        variant: 'error',
        title: 'Не удалось удалить',
        description: err,
      });
      setDeleteTarget(null);
      return;
    }

    if (deleteTarget.kind === 'file' && previewTarget?.id === deleteTarget.item.id) {
      setPreviewTarget(null);
    }
    setDeleteTarget(null);
    pushToast({
      variant: 'success',
      title: deleteTarget.kind === 'folder' ? 'Папка удалена' : 'Файл удалён',
    });
  }, [deleteTarget, filesStore, previewTarget?.id, pushToast]);

  const handleLoadPreviewContent = useCallback(
    (fileId: string, signal?: AbortSignal) => filesStore.fetchFileContent(fileId, signal),
    [filesStore],
  );

  const handleDownload = useCallback(
    async (file: FileItem) => {
      const err = await filesStore.downloadFile(file);
      if (err) {
        pushToast({
          variant: 'error',
          title: 'Ошибка скачивания',
          description: err,
        });
      }
    },
    [filesStore, pushToast],
  );

  const moveOptions: SelectOption[] = useMemo(() => {
    const excludedId = moveTarget?.kind === 'folder' ? moveTarget.item.id : null;
    const base = [{ value: '', label: 'Корневой каталог' }];
    const others = filesStore.availableMoveFolders
      .filter((f) => f.id !== excludedId)
      .map((f) => ({ value: f.id, label: f.name }));
    return [...base, ...others];
  }, [filesStore.availableMoveFolders, moveTarget]);

  const columns: TableColumn<DirectoryRow>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Название',
        render: (row) => {
          if (row.kind === 'folder') {
            return (
              <button
                type="button"
                title={row.item.name}
                onClick={() => void filesStore.openFolder(row.item)}
                className="flex items-center gap-3 text-left font-medium text-[var(--dmc-color-text-primary)] hover:text-[#2196f3] transition-colors cursor-pointer min-w-0 max-w-full"
              >
                <Folder className="w-4 h-4 text-[#2196f3] shrink-0 fill-[#2196f3]/15" />
                <span className="truncate">{row.item.name}</span>
              </button>
            );
          }
          const isPreviewable = Boolean(
            getPreviewKind(row.item.name, row.item.mime_type),
          );
          if (isPreviewable) {
            return (
              <button
                type="button"
                title={`Предпросмотр: ${row.item.name}`}
                onClick={() => setPreviewTarget(row.item)}
                className="flex items-center gap-3 text-left text-[var(--dmc-color-text-primary)] hover:text-[#2196f3] transition-colors cursor-pointer min-w-0 max-w-full"
              >
                <FileText className="w-4 h-4 text-[#2196f3] shrink-0" />
                <span className="truncate font-medium">
                  {row.item.name || 'Без названия'}
                </span>
              </button>
            );
          }
          return (
            <div className="flex items-center gap-3 min-w-0" title={row.item.name}>
              <FileText className="w-4 h-4 text-[var(--dmc-color-text-secondary)] shrink-0" />
              <span className="truncate text-[var(--dmc-color-text-primary)]">
                {row.item.name || 'Без названия'}
              </span>
            </div>
          );
        },
      },
      {
        key: 'format',
        header: 'Формат',
        width: '110px',
        render: (row) => (
          <span
            className="font-mono text-xs text-[var(--dmc-color-text-secondary)] whitespace-nowrap"
            title={row.kind === 'file' ? (row.item.mime_type ?? undefined) : undefined}
          >
            {row.kind === 'folder'
              ? 'Папка'
              : getFileFormatLabel(row.item.name, row.item.mime_type)}
          </span>
        ),
      },
      {
        key: 'size',
        header: 'Размер',
        align: 'right',
        width: '120px',
        render: (row) => (
          <span className="font-mono text-xs text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
            {row.kind === 'file' ? formatBytes(row.item.size ?? row.item.size_bytes) : '—'}
          </span>
        ),
      },
      {
        key: 'updated',
        header: 'Изменён',
        align: 'right',
        width: '170px',
        render: (row) => (
          <span className="font-mono text-xs text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
            {formatDateTime(row.item.updated_at ?? row.item.created_at)}
          </span>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: '136px',
        render: (row) => {
          const isPreviewable =
            row.kind === 'file' &&
            Boolean(getPreviewKind(row.item.name, row.item.mime_type));
          const menuItems: DropdownMenuItem[] = canWrite
            ? [
                {
                  key: 'rename',
                  label: 'Переименовать',
                  icon: <Pencil className="w-3.5 h-3.5" />,
                  onClick: () => setRenameTarget(row),
                },
                {
                  key: 'move',
                  label: 'Переместить',
                  icon: <FolderInput className="w-3.5 h-3.5" />,
                  onClick: () => openMoveDialog(row),
                },
                {
                  key: 'delete',
                  label: 'Удалить',
                  icon: <Trash2 className="w-3.5 h-3.5" />,
                  danger: true,
                  onClick: () => setDeleteTarget(row),
                },
              ]
            : [];

          return (
            <div className="flex items-center justify-end gap-1">
              {row.kind === 'file' && isPreviewable ? (
                <IconButton
                  label={`Предпросмотр ${row.item.name}`}
                  onClick={() => setPreviewTarget(row.item)}
                >
                  <Eye className="w-4 h-4" />
                </IconButton>
              ) : null}
              {row.kind === 'file' ? (
                <IconButton
                  label={`Скачать ${row.item.name}`}
                  disabled={filesStore.downloadingId === row.item.id}
                  onClick={() => void handleDownload(row.item)}
                >
                  <Download className="w-4 h-4" />
                </IconButton>
              ) : null}
              {canWrite ? <DropdownMenu items={menuItems} /> : null}
            </div>
          );
        },
      },
    ],
    [canWrite, filesStore, filesStore.downloadingId, handleDownload, openMoveDialog],
  );

  const breadcrumbItems = useMemo(
    () =>
      filesStore.breadcrumbs.map((b, idx) => ({
        id: b.id ?? `root-${idx}`,
        label: b.name,
      })),
    [filesStore.breadcrumbs],
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Файловое хранилище"
        description="Корпоративные документы, каталоги подразделений и рабочие материалы."
        actions={
          <>
            <IconButton
              label="Обновить список"
              variant="secondary"
              size="md"
              disabled={filesStore.loading}
              onClick={() => void filesStore.loadDirectory(filesStore.currentFolderId)}
            >
              <RefreshCw className={`w-4 h-4 ${filesStore.loading ? 'animate-spin' : ''}`} />
            </IconButton>
            {canWrite ? (
              <Button
                variant="primary"
                leftIcon={<FolderPlus className="w-4 h-4" />}
                onClick={() => setCreateOpen(true)}
              >
                Создать папку
              </Button>
            ) : null}
          </>
        }
      />

      {filesStore.error ? (
        <Alert
          variant="error"
          message={filesStore.error}
          onDismiss={() => filesStore.clearError()}
        />
      ) : null}

      {canWrite ? (
        <FileDropzone
          loading={filesStore.uploading}
          progress={filesStore.uploadProgress}
          onFilesSelected={(selected) => void handleUpload(selected)}
          onUploadTree={(payload) => void handleUploadTree(payload)}
          onError={(msg) =>
            pushToast({
              variant: 'warning',
              title: 'Загрузка отменена',
              description: msg,
            })
          }
        />
      ) : null}

      <Surface>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-[var(--dmc-color-surface)]">
          <div className="flex flex-col gap-1 min-w-0">
            <Breadcrumbs
              items={breadcrumbItems}
              onNavigate={(idx) => void filesStore.navigateToBreadcrumb(idx)}
            />
            <div className="flex items-center gap-2 px-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
              <span>Папок: {filesStore.folders.length}</span>
              <span aria-hidden="true">·</span>
              <span>Файлов: {filesStore.files.length}</span>
            </div>
          </div>

          <div className="w-full sm:w-64 shrink-0">
            <Input
              inputSize="sm"
              placeholder="Поиск в текущей папке…"
              value={filesStore.searchQuery}
              onChange={(e) => filesStore.setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </div>
        </div>

        <Divider />

        <Table
          columns={columns}
          data={rows}
          rowKey={(row) => row.id}
          loading={filesStore.loading}
          emptyState={
            <EmptyState
              icon={<Folder className="w-5 h-5" />}
              title={
                filesStore.searchQuery.trim()
                  ? 'Ничего не найдено'
                  : 'В этой папке пока нет файлов и подпапок'
              }
              description={
                filesStore.searchQuery.trim()
                  ? 'Измените поисковый запрос или очистите фильтр.'
                  : canWrite
                    ? 'Создайте папку или перетащите файлы и целые папки в область загрузки выше.'
                    : 'Файлы появятся здесь после загрузки ответственными сотрудниками.'
              }
              action={
                filesStore.searchQuery.trim() ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => filesStore.setSearchQuery('')}
                  >
                    Сбросить поиск
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </Surface>

      <CreateFolderModal
        open={createOpen}
        mutating={filesStore.mutating}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (name) => {
          const err = await filesStore.createFolder(name);
          if (!err) {
            setCreateOpen(false);
            pushToast({ variant: 'success', title: 'Папка создана' });
          }
          return err;
        }}
      />

      <RenameModal
        target={renameTarget}
        mutating={filesStore.mutating}
        onClose={() => setRenameTarget(null)}
        onSubmit={async (target, newName) => {
          const err =
            target.kind === 'folder'
              ? await filesStore.updateFolder(target.item.id, { name: newName })
              : await filesStore.updateFile(target.item.id, { name: newName });
          if (!err) {
            setRenameTarget(null);
            pushToast({ variant: 'success', title: 'Название обновлено' });
          }
          return err;
        }}
      />

      <MoveModal
        target={moveTarget}
        options={moveOptions}
        mutating={filesStore.mutating}
        onClose={() => setMoveTarget(null)}
        onSubmit={async (target, destination) => {
          const err =
            target.kind === 'folder'
              ? await filesStore.updateFolder(target.item.id, { parent_id: destination })
              : await filesStore.updateFile(target.item.id, { folder_id: destination });
          if (!err) {
            setMoveTarget(null);
            pushToast({ variant: 'success', title: 'Объект перемещён' });
          }
          return err;
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
        title={deleteTarget?.kind === 'folder' ? 'Удалить папку?' : 'Удалить файл?'}
        description={
          deleteTarget?.kind === 'folder'
            ? `Папка «${deleteTarget.item.name}» будет удалена. Удаление возможно только если папка пуста.`
            : `Файл «${deleteTarget?.item.name ?? ''}» будет удалён без возможности восстановления.`
        }
        confirmLabel="Удалить"
        danger
        loading={filesStore.mutating}
      />

      <FilePreviewModal
        file={previewTarget}
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        onLoadContent={handleLoadPreviewContent}
        onDownload={(file) => void handleDownload(file)}
      />
    </div>
  );
});

const CreateFolderModal: React.FC<{
  open: boolean;
  mutating: boolean;
  onClose: () => void;
  onSubmit: (name: string) => Promise<string | null>;
}> = ({ open, mutating, onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const err = await onSubmit(name);
    if (err) setError(err);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новая папка"
      description="Папка будет создана в текущей открытой директории."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutating}>
            Отмена
          </Button>
          <Button type="submit" form="create-folder-form" variant="primary" loading={mutating}>
            Создать
          </Button>
        </>
      }
    >
      <form id="create-folder-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error ? <Alert variant="error" message={error} /> : null}
        <Input
          label="Название папки"
          placeholder="Например, Договоры 2026"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </form>
    </Modal>
  );
};

const RenameModal: React.FC<{
  target: DirectoryRow | null;
  mutating: boolean;
  onClose: () => void;
  onSubmit: (target: DirectoryRow, newName: string) => Promise<string | null>;
}> = ({ target, mutating, onClose, onSubmit }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setValue(target.item.name);
      setError(null);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError(null);
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Введите новое название.');
      return;
    }
    const err = await onSubmit(target, trimmed);
    if (err) setError(err);
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={target?.kind === 'folder' ? 'Переименовать папку' : 'Переименовать файл'}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutating}>
            Отмена
          </Button>
          <Button type="submit" form="rename-form" variant="primary" loading={mutating}>
            Сохранить
          </Button>
        </>
      }
    >
      <form id="rename-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error ? <Alert variant="error" message={error} /> : null}
        <Input
          label="Новое название"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
      </form>
    </Modal>
  );
};

const MoveModal: React.FC<{
  target: DirectoryRow | null;
  options: SelectOption[];
  mutating: boolean;
  onClose: () => void;
  onSubmit: (target: DirectoryRow, destination: string | null) => Promise<string | null>;
}> = ({ target, options, mutating, onClose, onSubmit }) => {
  const [parentId, setParentId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      const currentParent =
        target.kind === 'folder' ? target.item.parent_id : target.item.folder_id;
      setParentId(currentParent ?? '');
      setError(null);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError(null);
    const err = await onSubmit(target, parentId === '' ? null : parentId);
    if (err) setError(err);
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={target?.kind === 'folder' ? 'Переместить папку' : 'Переместить файл'}
      description={`Выберите целевой каталог для «${target?.item.name ?? ''}».`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutating}>
            Отмена
          </Button>
          <Button type="submit" form="move-form" variant="primary" loading={mutating}>
            Переместить
          </Button>
        </>
      }
    >
      <form id="move-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error ? <Alert variant="error" message={error} /> : null}
        <Select
          label="Папка назначения"
          value={parentId}
          onChange={(e) => setParentId(e.target.value)}
          options={options}
        />
      </form>
    </Modal>
  );
};
