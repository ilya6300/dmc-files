import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  Download,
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
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
  Surface,
  Table,
  useToast,
} from '@dmc-ui';
import type { DropdownMenuItem, TableColumn } from '@dmc-ui';
import { useStores } from '../stores/RootStore';
import type { FileItem, FolderItem } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/format';

type DirectoryRow =
  | { kind: 'folder'; id: string; item: FolderItem }
  | { kind: 'file'; id: string; item: FileItem };

export const FilesView: React.FC = observer(() => {
  const { authStore, filesStore } = useStores();
  const { pushToast } = useToast();
  const canWrite = authStore.canUploadFiles;

  // Create folder dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Rename dialog
  const [renameTarget, setRenameTarget] = useState<DirectoryRow | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Move dialog
  const [moveTarget, setMoveTarget] = useState<DirectoryRow | null>(null);
  const [moveParentId, setMoveParentId] = useState<string>('');

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<DirectoryRow | null>(null);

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

  const handleUpload = async (selectedFiles: File[]) => {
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
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const err = await filesStore.createFolder(newFolderName);
    if (err) {
      setModalError(err);
      return;
    }
    setCreateOpen(false);
    setNewFolderName('');
    pushToast({ variant: 'success', title: 'Папка создана' });
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    setModalError(null);
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setModalError('Введите новое название.');
      return;
    }

    const err =
      renameTarget.kind === 'folder'
        ? await filesStore.updateFolder(renameTarget.item.id, { name: trimmed })
        : await filesStore.updateFile(renameTarget.item.id, { name: trimmed });

    if (err) {
      setModalError(err);
      return;
    }

    setRenameTarget(null);
    pushToast({ variant: 'success', title: 'Название обновлено' });
  };

  const openMoveDialog = (row: DirectoryRow) => {
    setModalError(null);
    setMoveTarget(row);
    const currentParent =
      row.kind === 'folder' ? row.item.parent_id : row.item.folder_id;
    setMoveParentId(currentParent ?? '');
    void filesStore.loadMoveTargets();
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    setModalError(null);
    const destination = moveParentId === '' ? null : moveParentId;

    const err =
      moveTarget.kind === 'folder'
        ? await filesStore.updateFolder(moveTarget.item.id, { parent_id: destination })
        : await filesStore.updateFile(moveTarget.item.id, { folder_id: destination });

    if (err) {
      setModalError(err);
      return;
    }

    setMoveTarget(null);
    pushToast({ variant: 'success', title: 'Объект перемещён' });
  };

  const handleDeleteConfirm = async () => {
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

    setDeleteTarget(null);
    pushToast({
      variant: 'success',
      title: deleteTarget.kind === 'folder' ? 'Папка удалена' : 'Файл удалён',
    });
  };

  const handleDownload = async (file: FileItem) => {
    const err = await filesStore.downloadFile(file);
    if (err) {
      pushToast({
        variant: 'error',
        title: 'Ошибка скачивания',
        description: err,
      });
    }
  };

  const moveOptions = useMemo(() => {
    const excludedId = moveTarget?.kind === 'folder' ? moveTarget.item.id : null;
    const base = [{ value: '', label: 'Корневой каталог' }];
    const others = filesStore.availableMoveFolders
      .filter((f) => f.id !== excludedId)
      .map((f) => ({ value: f.id, label: f.name }));
    return [...base, ...others];
  }, [filesStore.availableMoveFolders, moveTarget]);

  const columns: TableColumn<DirectoryRow>[] = [
    {
      key: 'name',
      header: 'Название',
      render: (row) => {
        if (row.kind === 'folder') {
          return (
            <button
              type="button"
              onClick={() => void filesStore.openFolder(row.item)}
              className="flex items-center gap-3 text-left font-medium text-slate-900 hover:text-blue-700 transition-colors cursor-pointer min-w-0 max-w-full"
            >
              <Folder className="w-4 h-4 text-blue-700 shrink-0 fill-blue-50" />
              <span className="truncate">{row.item.name}</span>
            </button>
          );
        }
        return (
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate text-slate-800">{row.item.name}</span>
          </div>
        );
      },
    },
    {
      key: 'size',
      header: 'Размер',
      align: 'right',
      width: '120px',
      render: (row) => (
        <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
          {row.kind === 'file' ? formatBytes(row.item.size) : '—'}
        </span>
      ),
    },
    {
      key: 'updated',
      header: 'Изменён',
      align: 'right',
      width: '170px',
      render: (row) => (
        <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
          {formatDateTime(row.item.updated_at ?? row.item.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      width: '104px',
      render: (row) => {
        const menuItems: DropdownMenuItem[] = canWrite
          ? [
              {
                key: 'rename',
                label: 'Переименовать',
                icon: <Pencil className="w-3.5 h-3.5" />,
                onClick: () => {
                  setModalError(null);
                  setRenameTarget(row);
                  setRenameValue(row.item.name);
                },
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
  ];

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
                onClick={() => {
                  setModalError(null);
                  setNewFolderName('');
                  setCreateOpen(true);
                }}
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
          onFilesSelected={(selected) => void handleUpload(selected)}
        />
      ) : null}

      <Surface>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-white">
          <div className="flex flex-col gap-1 min-w-0">
            <Breadcrumbs
              items={filesStore.breadcrumbs.map((b, idx) => ({
                id: b.id ?? `root-${idx}`,
                label: b.name,
              }))}
              onNavigate={(idx) => void filesStore.navigateToBreadcrumb(idx)}
            />
            <div className="flex items-center gap-2 px-2 text-xs text-slate-500 tabular-nums">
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
                    ? 'Создайте папку или загрузите файлы, перетащив их в область загрузки выше.'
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

      {/* Create Folder Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Новая папка"
        description="Папка будет создана в текущей открытой директории."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              disabled={filesStore.mutating}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              form="create-folder-form"
              variant="primary"
              loading={filesStore.mutating}
            >
              Создать
            </Button>
          </>
        }
      >
        <form id="create-folder-form" onSubmit={(e) => void handleCreateFolder(e)} className="space-y-4">
          {modalError ? <Alert variant="error" message={modalError} /> : null}
          <Input
            label="Название папки"
            placeholder="Например, Договоры 2026"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            autoFocus
          />
        </form>
      </Modal>

      {/* Rename Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={renameTarget?.kind === 'folder' ? 'Переименовать папку' : 'Переименовать файл'}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRenameTarget(null)}
              disabled={filesStore.mutating}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              form="rename-form"
              variant="primary"
              loading={filesStore.mutating}
            >
              Сохранить
            </Button>
          </>
        }
      >
        <form id="rename-form" onSubmit={(e) => void handleRenameSubmit(e)} className="space-y-4">
          {modalError ? <Alert variant="error" message={modalError} /> : null}
          <Input
            label="Новое название"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            autoFocus
          />
        </form>
      </Modal>

      {/* Move Modal */}
      <Modal
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title={moveTarget?.kind === 'folder' ? 'Переместить папку' : 'Переместить файл'}
        description={`Выберите целевой каталог для «${moveTarget?.item.name ?? ''}».`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setMoveTarget(null)}
              disabled={filesStore.mutating}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              form="move-form"
              variant="primary"
              loading={filesStore.mutating}
            >
              Переместить
            </Button>
          </>
        }
      >
        <form id="move-form" onSubmit={(e) => void handleMoveSubmit(e)} className="space-y-4">
          {modalError ? <Alert variant="error" message={modalError} /> : null}
          <Select
            label="Папка назначения"
            value={moveParentId}
            onChange={(e) => setMoveParentId(e.target.value)}
            options={moveOptions}
          />
        </form>
      </Modal>

      {/* Delete Confirm */}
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
    </div>
  );
});
