import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  Check,
  ClipboardPaste,
  Download,
  Eye,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Loader2,
  Minus,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  X,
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
import type { ClipboardItem } from '../stores/FilesStore';
import type { FileItem, FolderItem } from '../types/api';
import { FolderTreePanel } from '../components/files/FolderTreePanel';
import type { UploadTreePayload } from '../utils/folderUpload';
import {
  formatBytes,
  formatDateTime,
  formatEta,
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
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [treeOpen, setTreeOpen] = useState(true);
  const [draggedItems, setDraggedItems] = useState<ClipboardItem[]>([]);
  const [tableDropFolderId, setTableDropFolderId] = useState<string | null>(null);

  useEffect(() => {
    void filesStore.loadDirectory(filesStore.currentFolderId);
  }, [filesStore]);

  useEffect(() => {
    setSelectedKeys(new Set());
  }, [filesStore.currentFolderId]);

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

  const visibleSelectedRows = useMemo(
    () => rows.filter((row) => selectedKeys.has(row.id)),
    [rows, selectedKeys],
  );

  const allVisibleSelected =
    rows.length > 0 && visibleSelectedRows.length === rows.length;
  const someVisibleSelected =
    visibleSelectedRows.length > 0 && visibleSelectedRows.length < rows.length;

  const toggleRowSelection = useCallback((rowId: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  }, []);

  const toggleAllSelection = useCallback(() => {
    setSelectedKeys((prev) => {
      const allSelected = rows.length > 0 && rows.every((r) => prev.has(r.id));
      if (allSelected) {
        return new Set();
      }
      return new Set(rows.map((r) => r.id));
    });
  }, [rows]);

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

  const rowToClipboardItem = useCallback(
    (row: DirectoryRow): ClipboardItem => ({
      kind: row.kind,
      id: row.item.id,
      name: row.item.name,
      sourceFolderId: filesStore.currentFolderId,
    }),
    [filesStore.currentFolderId],
  );

  const reportMoveResult = useCallback(
    (result: { moved: number; skipped: number; errors: string[] }) => {
      if (result.moved > 0) {
        pushToast({
          variant: 'success',
          title: `Перемещено объектов: ${result.moved}`,
          description:
            result.skipped > 0 ? `Пропущено (уже в этой папке): ${result.skipped}` : undefined,
        });
      } else if (result.skipped > 0 && result.errors.length === 0) {
        pushToast({
          variant: 'info',
          title: 'Объекты уже находятся в выбранной папке',
        });
      }
      for (const msg of result.errors.slice(0, 5)) {
        pushToast({
          variant: 'error',
          title: 'Не удалось переместить',
          description: msg,
        });
      }
    },
    [pushToast],
  );

  const handleCutRows = useCallback(
    (targetRows: DirectoryRow[]) => {
      if (!canWrite || targetRows.length === 0) return;
      const items = targetRows.map(rowToClipboardItem);
      filesStore.setClipboard(items);
      pushToast({
        variant: 'info',
        title: `Вырезано объектов: ${items.length}`,
        description: 'Откройте целевую папку и нажмите «Вставить сюда» или Ctrl+V.',
      });
    },
    [canWrite, filesStore, pushToast, rowToClipboardItem],
  );

  const handlePasteHere = useCallback(async () => {
    if (!canWrite || filesStore.clipboard.length === 0 || filesStore.mutating) return;
    const itemsToMove = [...filesStore.clipboard];
    const result = await filesStore.moveItems(itemsToMove, filesStore.currentFolderId);
    if (result.moved > 0 || result.errors.length === 0) {
      filesStore.clearClipboard();
    }
    reportMoveResult(result);
  }, [canWrite, filesStore, reportMoveResult]);

  const handleDropItemsOnFolder = useCallback(
    async (targetFolderId: string | null) => {
      if (!canWrite || draggedItems.length === 0) return;
      const itemsToMove = [...draggedItems];
      setDraggedItems([]);
      setTableDropFolderId(null);
      const result = await filesStore.moveItems(itemsToMove, targetFolderId);
      if (result.moved > 0) {
        setSelectedKeys(new Set());
      }
      reportMoveResult(result);
    },
    [canWrite, draggedItems, filesStore, reportMoveResult],
  );

  useEffect(() => {
    if (!canWrite) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (createOpen || renameTarget || moveTarget || deleteTarget || previewTarget) {
        return;
      }
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;
      const key = e.key.toLowerCase();
      const isCut = e.code === 'KeyX' || key === 'x' || key === 'ч';
      const isPaste = e.code === 'KeyV' || key === 'v' || key === 'м';
      if (isCut && visibleSelectedRows.length > 0) {
        e.preventDefault();
        handleCutRows(visibleSelectedRows);
      } else if (isPaste && filesStore.clipboard.length > 0) {
        e.preventDefault();
        void handlePasteHere();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    canWrite,
    createOpen,
    deleteTarget,
    filesStore.clipboard.length,
    handleCutRows,
    handlePasteHere,
    moveTarget,
    previewTarget,
    renameTarget,
    visibleSelectedRows,
  ]);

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

  const handleDownloadFolder = useCallback(
    async (folder: FolderItem) => {
      const result = await filesStore.downloadFolder(folder);
      if (result.cancelled) {
        pushToast({
          variant: 'info',
          title: 'Скачивание отменено',
        });
        return;
      }
      if (result.error) {
        pushToast({
          variant: 'error',
          title: 'Не удалось скачать папку',
          description: result.error,
        });
        return;
      }
      pushToast({
        variant: 'success',
        title: `Папка «${folder.name}» скачана`,
        description:
          result.fileCount !== undefined
            ? `Файлов в архиве: ${result.fileCount}`
            : undefined,
      });
    },
    [filesStore, pushToast],
  );

  const handleBulkDownload = useCallback(async () => {
    const selectedFolders = visibleSelectedRows
      .filter((r): r is Extract<DirectoryRow, { kind: 'folder' }> => r.kind === 'folder')
      .map((r) => r.item);
    const selectedFiles = visibleSelectedRows
      .filter((r): r is Extract<DirectoryRow, { kind: 'file' }> => r.kind === 'file')
      .map((r) => r.item);

    const result = await filesStore.downloadSelection({
      folders: selectedFolders,
      files: selectedFiles,
    });

    if (result.cancelled) {
      pushToast({
        variant: 'info',
        title: 'Скачивание отменено',
      });
      return;
    }
    if (result.error) {
      pushToast({
        variant: 'error',
        title: 'Ошибка группового скачивания',
        description: result.error,
      });
      return;
    }
    if (selectedFolders.length > 0 || selectedFiles.length > 1) {
      pushToast({
        variant: 'success',
        title: 'Архив сформирован и скачан',
        description:
          result.fileCount !== undefined
            ? `Файлов в архиве: ${result.fileCount}`
            : undefined,
      });
    }
  }, [filesStore, pushToast, visibleSelectedRows]);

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
        key: 'select',
        width: '44px',
        header: (
          <TableCheckbox
            checked={allVisibleSelected}
            indeterminate={someVisibleSelected}
            disabled={rows.length === 0 || filesStore.loading}
            label="Выбрать все файлы и папки"
            onChange={toggleAllSelection}
          />
        ),
        render: (row) => (
          <TableCheckbox
            checked={selectedKeys.has(row.id)}
            label={`Выбрать ${row.item.name}`}
            onChange={() => toggleRowSelection(row.id)}
          />
        ),
      },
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
        width: '84px',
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
        width: '96px',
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
        width: '148px',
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
        width: '124px',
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
                  key: 'cut',
                  label: 'Вырезать',
                  icon: <Scissors className="w-3.5 h-3.5" />,
                  onClick: () => handleCutRows([row]),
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
                  disabled={
                    filesStore.downloadingId === row.item.id ||
                    filesStore.downloadingArchive
                  }
                  onClick={() => void handleDownload(row.item)}
                >
                  {filesStore.downloadingId === row.item.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </IconButton>
              ) : (
                <IconButton
                  label={`Скачать папку ${row.item.name} (ZIP)`}
                  disabled={
                    filesStore.downloadingId === row.item.id ||
                    filesStore.downloadingArchive
                  }
                  onClick={() => void handleDownloadFolder(row.item)}
                >
                  {filesStore.downloadingId === row.item.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </IconButton>
              )}
              {canWrite ? <DropdownMenu items={menuItems} /> : null}
            </div>
          );
        },
      },
    ],
    [
      allVisibleSelected,
      canWrite,
      filesStore,
      filesStore.downloadingArchive,
      filesStore.downloadingId,
      filesStore.loading,
      handleCutRows,
      handleDownload,
      handleDownloadFolder,
      openMoveDialog,
      rows.length,
      selectedKeys,
      someVisibleSelected,
      toggleAllSelection,
      toggleRowSelection,
    ],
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
        title="Файловое хранилище DMC"
        description="Дистрибутивы инструкции и полезные материалы"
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

      <div className="flex items-start gap-4 min-w-0">
        {treeOpen ? (
          <FolderTreePanel
            canWrite={canWrite}
            onCollapse={() => setTreeOpen(false)}
            onDropItems={(targetFolderId) => void handleDropItemsOnFolder(targetFolderId)}
            isDraggingInternal={draggedItems.length > 0}
          />
        ) : null}

        <div className="flex-1 min-w-0">
          <Surface>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-[var(--dmc-color-surface)]">
              <div className="flex items-start gap-2 min-w-0">
                {!treeOpen ? (
                  <div className="hidden lg:block shrink-0 mt-0.5">
                    <IconButton
                      label="Показать дерево папок"
                      variant="secondary"
                      size="sm"
                      onClick={() => setTreeOpen(true)}
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </IconButton>
                  </div>
                ) : null}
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

            {canWrite && filesStore.clipboard.length > 0 ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 bg-[#2196f3]/10 border-l-2 border-[#2196f3]">
                  <div className="flex items-center flex-wrap gap-2 text-[13px] text-[var(--dmc-color-text-primary)] tabular-nums">
                    <Scissors className="w-4 h-4 text-[#2196f3] shrink-0" />
                    <span className="font-semibold">
                      Вырезано: {filesStore.clipboard.length}
                    </span>
                    <span aria-hidden="true" className="text-[var(--dmc-color-text-secondary)]">
                      ·
                    </span>
                    <span className="text-xs text-[var(--dmc-color-text-secondary)]">
                      Откройте нужную папку и нажмите «Вставить сюда» (или Ctrl+V)
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<X className="w-3.5 h-3.5" />}
                      onClick={() => filesStore.clearClipboard()}
                      disabled={filesStore.mutating}
                    >
                      Отмена
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<ClipboardPaste className="w-4 h-4" />}
                      loading={filesStore.mutating}
                      onClick={() => void handlePasteHere()}
                    >
                      Вставить сюда
                    </Button>
                  </div>
                </div>
                <Divider />
              </>
            ) : null}

            {visibleSelectedRows.length > 0 ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 bg-[var(--dmc-color-focus-bg)]">
                  <div className="flex items-center flex-wrap gap-2 text-[13px] text-[var(--dmc-color-text-primary)] tabular-nums">
                    <span className="font-semibold">
                      Выбрано: {visibleSelectedRows.length}
                    </span>
                    <span aria-hidden="true" className="text-[var(--dmc-color-text-secondary)]">
                      ·
                    </span>
                    <span className="text-xs text-[var(--dmc-color-text-secondary)]">
                      Папок:{' '}
                      {visibleSelectedRows.filter((r) => r.kind === 'folder').length}
                      {' · '}Файлов:{' '}
                      {visibleSelectedRows.filter((r) => r.kind === 'file').length}
                    </span>
                  </div>

                  <div className="flex items-center flex-wrap gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<X className="w-3.5 h-3.5" />}
                      onClick={() => setSelectedKeys(new Set())}
                      disabled={filesStore.downloadingArchive}
                    >
                      Снять выделение
                    </Button>
                    {canWrite ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Scissors className="w-3.5 h-3.5" />}
                        onClick={() => handleCutRows(visibleSelectedRows)}
                        disabled={filesStore.mutating}
                      >
                        Вырезать
                      </Button>
                    ) : null}
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Download className="w-4 h-4" />}
                      loading={filesStore.downloadingArchive}
                      onClick={() => void handleBulkDownload()}
                    >
                      {visibleSelectedRows.length === 1 &&
                      visibleSelectedRows[0].kind === 'file'
                        ? 'Скачать файл'
                        : 'Скачать выбранное (ZIP)'}
                    </Button>
                  </div>
                </div>
                <Divider />
              </>
            ) : null}

            {filesStore.downloadProgress ? (
              <>
                <DownloadProgressBar
                  progress={filesStore.downloadProgress}
                  onCancel={() => filesStore.cancelArchiveDownload()}
                />
                <Divider />
              </>
            ) : null}

            <Table
              columns={columns}
              data={rows}
              rowKey={(row) => row.id}
              loading={filesStore.loading}
              fixedLayout
              isRowSelected={(row) => selectedKeys.has(row.id)}
              getRowProps={(row) => {
                const isCut = filesStore.isInClipboard(row.kind, row.item.id);
                const isDropTarget =
                  row.kind === 'folder' && tableDropFolderId === row.item.id;
                const className = [
                  isCut ? 'opacity-50' : '',
                  isDropTarget ? 'bg-[#2196f3]/20 ring-1 ring-inset ring-[#2196f3]/70' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                if (!canWrite) {
                  return className ? { className } : {};
                }

                return {
                  draggable: true,
                  className,
                  onDragStart: (e) => {
                    const itemsToDrag = selectedKeys.has(row.id)
                      ? visibleSelectedRows.map(rowToClipboardItem)
                      : [rowToClipboardItem(row)];
                    setDraggedItems(itemsToDrag);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', itemsToDrag.map((i) => i.name).join(', '));
                  },
                  onDragEnd: () => {
                    setDraggedItems([]);
                    setTableDropFolderId(null);
                  },
                  ...(row.kind === 'folder'
                    ? {
                        onDragOver: (e: React.DragEvent<HTMLTableRowElement>) => {
                          if (draggedItems.length === 0) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (tableDropFolderId !== row.item.id) {
                            setTableDropFolderId(row.item.id);
                          }
                        },
                        onDragLeave: () => {
                          if (tableDropFolderId === row.item.id) {
                            setTableDropFolderId(null);
                          }
                        },
                        onDrop: (e: React.DragEvent<HTMLTableRowElement>) => {
                          if (draggedItems.length === 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          void handleDropItemsOnFolder(row.item.id);
                        },
                      }
                    : {}),
                };
              }}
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
        </div>
      </div>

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

const TableCheckbox: React.FC<{
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}> = ({ checked, indeterminate = false, disabled = false, label, onChange }) => {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={`w-[18px] h-[18px] rounded-[4px] border inline-flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
        checked || indeterminate
          ? 'bg-[#2196f3] border-[#2196f3] text-white'
          : 'bg-[var(--dmc-color-surface)] border-[var(--dmc-color-chip-idle-border)] hover:border-[#2196f3]'
      }`}
    >
      {indeterminate ? (
        <Minus className="w-3 h-3 stroke-[2.5]" />
      ) : checked ? (
        <Check className="w-3 h-3 stroke-[2.5]" />
      ) : null}
    </button>
  );
};

const DownloadProgressBar: React.FC<{
  progress: NonNullable<ReturnType<typeof useStores>['filesStore']['downloadProgress']>;
  onCancel: () => void;
}> = ({ progress, onCancel }) => {
  const isByteProgress = progress.loadedBytes !== undefined;
  const loadedBytes = progress.loadedBytes ?? 0;
  const totalBytes = progress.totalBytes ?? 0;

  const ratio = isByteProgress
    ? totalBytes > 0
      ? Math.min(1, Math.max(0, loadedBytes / totalBytes))
      : 0
    : progress.total > 0
      ? Math.min(1, Math.max(0, progress.completed / progress.total))
      : 0;
  const percent = Math.round(ratio * 100);

  const phaseText = isByteProgress
    ? 'Скачивание файла'
    : progress.phase === 'scanning'
      ? `Подготовка архива · ${progress.label}`
      : progress.phase === 'packing'
        ? `Упаковка ZIP · ${progress.currentName}`
        : `Скачивание файлов (${progress.completed} / ${progress.total})`;

  const byteStatsText = isByteProgress
    ? totalBytes > 0
      ? `${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)}`
      : formatBytes(loadedBytes)
    : null;

  const speedText =
    isByteProgress && progress.speedBps && progress.speedBps > 0
      ? `${formatBytes(progress.speedBps)}/с`
      : null;

  const etaText =
    isByteProgress && progress.etaSeconds !== undefined && totalBytes > 0
      ? `осталось ${formatEta(progress.etaSeconds)}`
      : null;

  return (
    <div
      aria-live="polite"
      className="px-5 py-3 bg-[var(--dmc-color-surface-subtle)] flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-4 text-[12px]">
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 className="w-3.5 h-3.5 text-[#2196f3] animate-spin shrink-0" />
          <span className="font-medium text-[var(--dmc-color-text-primary)] whitespace-nowrap shrink-0">
            {phaseText}
          </span>
          {progress.phase !== 'packing' && progress.currentName ? (
            <>
              <span
                aria-hidden="true"
                className="text-[var(--dmc-color-text-secondary)] shrink-0"
              >
                ·
              </span>
              <span
                className="truncate text-[var(--dmc-color-text-secondary)]"
                title={progress.currentName}
              >
                {progress.currentName}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap justify-end">
          {byteStatsText ? (
            <span className="font-mono text-[12px] text-[var(--dmc-color-text-primary)] tabular-nums whitespace-nowrap">
              {byteStatsText}
            </span>
          ) : null}
          {speedText ? (
            <span className="font-mono text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
              {speedText}
            </span>
          ) : null}
          {etaText ? (
            <span className="font-mono text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
              {etaText}
            </span>
          ) : null}
          {(isByteProgress ? totalBytes > 0 : progress.total > 0) ? (
            <span className="font-mono text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
              {percent}%
            </span>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={(isByteProgress ? totalBytes : progress.total) || 100}
        aria-valuenow={isByteProgress ? loadedBytes : progress.completed}
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dmc-color-border)]"
      >
        {(isByteProgress ? totalBytes > 0 : progress.total > 0) ? (
          <div
            className="h-full w-full origin-left rounded-full bg-[#2196f3] transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${ratio})` }}
          />
        ) : (
          <div className="h-full w-1/3 rounded-full bg-[#2196f3]/75 animate-pulse" />
        )}
      </div>
    </div>
  );
};
