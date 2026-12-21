import JSZip from 'jszip';
import { makeAutoObservable, runInAction } from 'mobx';
import { ApiError, apiClient } from '../api/client';
import type { FileItem, FolderBreadcrumb, FolderItem } from '../types/api';
import {
  buildUploadTreeFromFileList,
  type UploadTreePayload,
} from '../utils/folderUpload';

export interface UploadProgressState {
  phase: 'scanning' | 'folders' | 'files';
  completed: number;
  total: number;
  phaseCurrent: number;
  phaseTotal: number;
  currentName: string;
  currentFileLoaded?: number;
  currentFileTotal?: number;
}

export interface UploadTreeResult {
  filesSucceeded: number;
  filesSkipped: number;
  foldersCreated: number;
  foldersReused: number;
  skippedSystemCount: number;
  errors: string[];
}

export interface DownloadProgressState {
  phase: 'scanning' | 'downloading' | 'packing';
  label: string;
  completed: number;
  total: number;
  currentName: string;
}

export interface ArchiveDownloadResult {
  error: string | null;
  cancelled?: boolean;
  fileCount?: number;
}

function normalizeList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.folders)) return obj.folders as T[];
    if (Array.isArray(obj.files)) return obj.files as T[];
  }
  return [];
}

function toApiFolderId(id: string): string | number {
  if (id !== '' && Number.isFinite(Number(id))) {
    return Number(id);
  }
  return id;
}

function mapRawFolder(item: Record<string, unknown>): FolderItem {
  return {
    id: String(item.id ?? ''),
    name: String(item.name ?? item.display_name ?? ''),
    parent_id:
      item.parent_id !== null && item.parent_id !== undefined
        ? String(item.parent_id)
        : null,
    created_at: typeof item.created_at === 'string' ? item.created_at : undefined,
    updated_at: typeof item.updated_at === 'string' ? item.updated_at : undefined,
  };
}

function extractCreatedFolderId(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const candidates = [
    obj.id,
    (obj.data as Record<string, unknown> | undefined)?.id,
    (obj.folder as Record<string, unknown> | undefined)?.id,
    (obj.item as Record<string, unknown> | undefined)?.id,
  ];
  for (const candidate of candidates) {
    if (candidate !== null && candidate !== undefined && String(candidate).trim() !== '') {
      return String(candidate);
    }
  }
  return null;
}

function mapRawFile(item: Record<string, unknown>): FileItem {
  const resolvedName = String(
    item.display_name ?? item.name ?? item.filename ?? '',
  );
  const resolvedSize =
    typeof item.size_bytes === 'number'
      ? item.size_bytes
      : typeof item.size === 'number'
        ? item.size
        : undefined;
  const resolvedMime =
    typeof item.mime_type === 'string'
      ? item.mime_type
      : typeof item.content_type === 'string'
        ? item.content_type
        : null;
  return {
    id: String(item.id ?? ''),
    name: resolvedName,
    display_name: resolvedName,
    folder_id:
      item.folder_id !== null && item.folder_id !== undefined
        ? String(item.folder_id)
        : null,
    size: resolvedSize,
    size_bytes: resolvedSize,
    mime_type: resolvedMime,
    created_at: typeof item.created_at === 'string' ? item.created_at : undefined,
    updated_at: typeof item.updated_at === 'string' ? item.updated_at : undefined,
  };
}

function sanitizeArchiveSegment(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[/\\:\*\?"<>|\x00-\x1f\x7f]/g, '_')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned;
}

function deduplicateZipEntryName(
  desiredName: string,
  usedNames: Set<string>,
): string {
  const lower = desiredName.toLowerCase();
  if (!usedNames.has(lower)) {
    usedNames.add(lower);
    return desiredName;
  }

  const dotIdx = desiredName.lastIndexOf('.');
  const hasExt = dotIdx > 0;
  const stem = hasExt ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = hasExt ? desiredName.slice(dotIdx) : '';

  let counter = 2;
  while (true) {
    const candidate = `${stem} (${counter})${ext}`;
    const candidateLower = candidate.toLowerCase();
    if (!usedNames.has(candidateLower)) {
      usedNames.add(candidateLower);
      return candidate;
    }
    counter += 1;
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

export class FilesStore {
  currentFolderId: string | null = null;
  breadcrumbs: FolderBreadcrumb[] = [{ id: null, name: 'Корневой каталог' }];

  folders: FolderItem[] = [];
  files: FileItem[] = [];
  availableMoveFolders: FolderItem[] = [];

  searchQuery = '';
  loading = false;
  uploading = false;
  uploadProgress: UploadProgressState | null = null;
  mutating = false;
  downloadingId: string | null = null;
  downloadingArchive = false;
  downloadProgress: DownloadProgressState | null = null;
  error: string | null = null;

  private directoryAbortController: AbortController | null = null;
  private directoryRequestId = 0;
  private downloadAbortController: AbortController | null = null;

  constructor() {
    makeAutoObservable<
      FilesStore,
      'directoryAbortController' | 'directoryRequestId' | 'downloadAbortController'
    >(this, {
      directoryAbortController: false,
      directoryRequestId: false,
      downloadAbortController: false,
    });
  }

  reset(): void {
    this.directoryAbortController?.abort();
    this.directoryAbortController = null;
    this.directoryRequestId += 1;
    this.downloadAbortController?.abort();
    this.downloadAbortController = null;
    this.currentFolderId = null;
    this.breadcrumbs = [{ id: null, name: 'Корневой каталог' }];
    this.folders = [];
    this.files = [];
    this.availableMoveFolders = [];
    this.searchQuery = '';
    this.loading = false;
    this.uploading = false;
    this.uploadProgress = null;
    this.mutating = false;
    this.downloadingId = null;
    this.downloadingArchive = false;
    this.downloadProgress = null;
    this.error = null;
  }

  cancelArchiveDownload(): void {
    this.downloadAbortController?.abort();
  }

  setUploadProgress(progress: UploadProgressState | null): void {
    this.uploadProgress = progress;
  }

  setSearchQuery(q: string): void {
    this.searchQuery = q;
  }

  clearError(): void {
    this.error = null;
  }

  get filteredFolders(): FolderItem[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.folders;
    return this.folders.filter((f) => f.name.toLowerCase().includes(q));
  }

  get filteredFiles(): FileItem[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.files;
    return this.files.filter((f) => f.name.toLowerCase().includes(q));
  }

  async loadDirectory(folderId: string | null = this.currentFolderId): Promise<void> {
    this.directoryAbortController?.abort();
    const controller = new AbortController();
    this.directoryAbortController = controller;
    const reqId = ++this.directoryRequestId;

    runInAction(() => {
      this.loading = true;
      this.error = null;
      this.currentFolderId = folderId;
    });

    const foldersPath = folderId
      ? `/folders?parent_id=${encodeURIComponent(folderId)}`
      : '/folders';
    const filesPath = folderId
      ? `/files?folder_id=${encodeURIComponent(folderId)}`
      : '/files';

    try {
      const [rawFolders, rawFiles] = await Promise.all([
        apiClient.request<unknown>(foldersPath, { method: 'GET', signal: controller.signal }),
        apiClient.request<unknown>(filesPath, { method: 'GET', signal: controller.signal }),
      ]);

      if (reqId !== this.directoryRequestId) return;

      runInAction(() => {
        this.folders = normalizeList<Record<string, unknown>>(rawFolders).map(mapRawFolder);
        this.files = normalizeList<Record<string, unknown>>(rawFiles).map(mapRawFile);
        this.loading = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.directoryRequestId) return;
      runInAction(() => {
        this.loading = false;
        this.error = err instanceof Error ? err.message : 'Не удалось загрузить содержимое каталога.';
      });
    }
  }

  async openFolder(folder: FolderItem): Promise<void> {
    const existingIndex = this.breadcrumbs.findIndex((b) => b.id === folder.id);
    if (existingIndex >= 0) {
      this.breadcrumbs = this.breadcrumbs.slice(0, existingIndex + 1);
    } else {
      this.breadcrumbs = [...this.breadcrumbs, { id: folder.id, name: folder.name }];
    }
    this.searchQuery = '';
    await this.loadDirectory(folder.id);
  }

  async navigateToBreadcrumb(index: number): Promise<void> {
    const target = this.breadcrumbs[index];
    if (!target) return;
    this.breadcrumbs = this.breadcrumbs.slice(0, index + 1);
    this.searchQuery = '';
    await this.loadDirectory(target.id);
  }

  async loadMoveTargets(): Promise<void> {
    if (this.currentFolderId === null && this.folders.length > 0) {
      runInAction(() => {
        this.availableMoveFolders = [...this.folders];
      });
      return;
    }

    try {
      const rootRaw = await apiClient.request<unknown>('/folders', { method: 'GET' });
      const rootFolders = normalizeList<FolderItem>(rootRaw).map((item) => ({
        ...item,
        id: String(item.id),
        parent_id: item.parent_id !== null && item.parent_id !== undefined ? String(item.parent_id) : null,
      }));
      // Include current directory children & root siblings so user has immediate targets
      const mergedMap = new Map<string, FolderItem>();
      for (const f of [...rootFolders, ...this.folders]) {
        mergedMap.set(f.id, f);
      }
      runInAction(() => {
        this.availableMoveFolders = Array.from(mergedMap.values());
      });
    } catch {
      runInAction(() => {
        this.availableMoveFolders = [...this.folders];
      });
    }
  }

  async createFolder(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return 'Введите название папки.';

    runInAction(() => {
      this.mutating = true;
    });

    try {
      const payload: Record<string, unknown> = { name: trimmed };
      if (this.currentFolderId !== null) {
        const numericId = Number(this.currentFolderId);
        payload.parent_id = Number.isFinite(numericId) ? numericId : this.currentFolderId;
      }
      await apiClient.request('/folders', { method: 'POST', body: payload });
      await this.loadDirectory(this.currentFolderId);
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        return 'Папка с таким именем уже существует в текущей директории.';
      }
      return err instanceof Error ? err.message : 'Не удалось создать папку.';
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
  }

  async updateFolder(
    id: string,
    payload: { name?: string; parent_id?: string | null },
  ): Promise<string | null> {
    runInAction(() => {
      this.mutating = true;
    });

    try {
      const body: Record<string, unknown> = {};
      if (payload.name !== undefined) {
        body.name = payload.name;
      }
      if (payload.parent_id !== undefined) {
        if (payload.parent_id === null) {
          body.parent_id = null;
        } else {
          const numericId = Number(payload.parent_id);
          body.parent_id = Number.isFinite(numericId) ? numericId : payload.parent_id;
        }
      }
      await apiClient.request(`/folders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body,
      });
      await this.loadDirectory(this.currentFolderId);
      return null;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          return 'Папка с таким именем уже существует в целевой директории.';
        }
        if (err.status === 404) {
          return 'Целевая родительская папка не найдена.';
        }
      }
      return err instanceof Error ? err.message : 'Не удалось обновить папку.';
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
  }

  async deleteFolder(id: string): Promise<string | null> {
    runInAction(() => {
      this.mutating = true;
    });

    try {
      await apiClient.request(`/folders/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        responseType: 'void',
      });
      await this.loadDirectory(this.currentFolderId);
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        return 'Нельзя удалить непустую папку. Сначала удалите вложенные папки и файлы.';
      }
      return err instanceof Error ? err.message : 'Не удалось удалить папку.';
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
  }

  private async fetchChildFolders(parentId: string | null): Promise<FolderItem[]> {
    const foldersPath = parentId
      ? `/folders?parent_id=${encodeURIComponent(parentId)}`
      : '/folders';
    const rawFolders = await apiClient.request<unknown>(foldersPath, { method: 'GET' });
    return normalizeList<Record<string, unknown>>(rawFolders).map(mapRawFolder);
  }

  private async resolveOrCreateFolder(
    name: string,
    parentId: string | null,
    childrenCache: Map<string, FolderItem[]>,
  ): Promise<{ id: string; created: boolean }> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Пустое имя папки.');
    }

    const cacheKey = parentId ?? '__ROOT__';
    let siblings = childrenCache.get(cacheKey);
    if (!siblings) {
      siblings = await this.fetchChildFolders(parentId);
      childrenCache.set(cacheKey, siblings);
    }

    const existing = siblings.find((f) => f.name.trim() === trimmed);
    if (existing && existing.id) {
      return { id: existing.id, created: false };
    }

    const payload: Record<string, unknown> = { name: trimmed };
    if (parentId !== null) {
      payload.parent_id = toApiFolderId(parentId);
    }

    try {
      const createdRaw = await apiClient.request<unknown>('/folders', {
        method: 'POST',
        body: payload,
      });
      const createdId = extractCreatedFolderId(createdRaw);
      if (createdId) {
        siblings.push({ id: createdId, name: trimmed, parent_id: parentId });
        return { id: createdId, created: true };
      }

      const refreshed = await this.fetchChildFolders(parentId);
      childrenCache.set(cacheKey, refreshed);
      const matched =
        refreshed.find((f) => f.name.trim() === trimmed) ??
        refreshed.find((f) => f.name.trim().toLowerCase() === trimmed.toLowerCase());
      if (matched && matched.id) {
        return { id: matched.id, created: true };
      }
      throw new Error('Сервер не вернул идентификатор созданной папки.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const refreshed = await this.fetchChildFolders(parentId);
        childrenCache.set(cacheKey, refreshed);
        const matched =
          refreshed.find((f) => f.name.trim() === trimmed) ??
          refreshed.find((f) => f.name.trim().toLowerCase() === trimmed.toLowerCase());
        if (matched && matched.id) {
          return { id: matched.id, created: false };
        }
      }
      throw err;
    }
  }

  async uploadTree(payload: UploadTreePayload): Promise<UploadTreeResult> {
    const targetFolderId = this.currentFolderId;
    const totalFolders = payload.folderPaths.length;
    const totalFiles = payload.files.length;
    const totalSteps = totalFolders + totalFiles;

    runInAction(() => {
      this.uploading = true;
      this.uploadProgress =
        totalSteps > 0
          ? {
              phase: totalFolders > 0 ? 'folders' : 'files',
              completed: 0,
              total: totalSteps,
              phaseCurrent: 0,
              phaseTotal: totalFolders > 0 ? totalFolders : totalFiles,
              currentName: '',
            }
          : null;
    });

    const folderIdMap = new Map<string, string | null>([['', targetFolderId]]);
    const childrenCache = new Map<string, FolderItem[]>();
    const errors: string[] = [];

    let completed = 0;
    let foldersCreated = 0;
    let foldersReused = 0;
    let filesSucceeded = 0;
    let filesSkipped = 0;

    for (let i = 0; i < totalFolders; i += 1) {
      const relPath = payload.folderPaths[i];
      const segments = relPath.split('/').filter(Boolean);
      const folderName = segments[segments.length - 1] ?? '';
      const parentPath = segments.slice(0, -1).join('/');

      runInAction(() => {
        this.uploadProgress = {
          phase: 'folders',
          completed,
          total: totalSteps,
          phaseCurrent: i + 1,
          phaseTotal: totalFolders,
          currentName: folderName,
        };
      });

      const parentId = folderIdMap.get(parentPath);
      if (parentId === undefined) {
        errors.push(`Папка «${relPath}»: пропущена из-за ошибки родительской папки.`);
        completed += 1;
        continue;
      }

      try {
        const resolved = await this.resolveOrCreateFolder(
          folderName,
          parentId,
          childrenCache,
        );
        folderIdMap.set(relPath, resolved.id);
        if (resolved.created) {
          foldersCreated += 1;
        } else {
          foldersReused += 1;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'не удалось создать папку.';
        errors.push(`Папка «${relPath}»: ${message}`);
      }

      completed += 1;
    }

    for (let i = 0; i < totalFiles; i += 1) {
      const { file, relativeFolderPath } = payload.files[i];
      const displayPath = relativeFolderPath
        ? `${relativeFolderPath}/${file.name}`
        : file.name;

      runInAction(() => {
        this.uploadProgress = {
          phase: 'files',
          completed,
          total: totalSteps,
          phaseCurrent: i + 1,
          phaseTotal: totalFiles,
          currentName: file.name,
          currentFileLoaded: 0,
          currentFileTotal: file.size,
        };
      });

      const destFolderId = folderIdMap.get(relativeFolderPath);
      if (destFolderId === undefined) {
        errors.push(
          `«${displayPath}»: пропущен, так как родительская папка не создана.`,
        );
        completed += 1;
        continue;
      }

      const formData = new FormData();
      formData.append('upload', file);
      if (destFolderId !== null) {
        formData.append('folder_id', destFolderId);
      }

      try {
        await apiClient.request('/files', {
          method: 'POST',
          body: formData,
          isMultipart: true,
          onUploadProgress: (loaded, total) => {
            const fileTotal = file.size > 0 ? file.size : (total ?? 0);
            const clampedLoaded =
              fileTotal > 0 ? Math.min(loaded, fileTotal) : loaded;
            runInAction(() => {
              if (this.uploadProgress?.phase === 'files') {
                this.uploadProgress = {
                  ...this.uploadProgress,
                  currentFileLoaded: clampedLoaded,
                  currentFileTotal: fileTotal,
                };
              }
            });
          },
        });
        filesSucceeded += 1;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 409) {
            filesSkipped += 1;
            completed += 1;
            continue;
          }
          if (err.status === 422) {
            errors.push(`«${displayPath}»: некорректное имя файла.`);
            completed += 1;
            continue;
          }
        }
        errors.push(
          `«${displayPath}»: ${err instanceof Error ? err.message : 'ошибка загрузки.'}`,
        );
      }

      completed += 1;
    }

    if (totalSteps > 0) {
      runInAction(() => {
        this.uploadProgress = {
          phase: totalFiles > 0 ? 'files' : 'folders',
          completed: totalSteps,
          total: totalSteps,
          phaseCurrent: totalFiles > 0 ? totalFiles : totalFolders,
          phaseTotal: totalFiles > 0 ? totalFiles : totalFolders,
          currentName: '',
        };
      });
    }

    if (this.currentFolderId === targetFolderId) {
      await this.loadDirectory(targetFolderId);
    }

    runInAction(() => {
      this.uploading = false;
      this.uploadProgress = null;
    });

    return {
      filesSucceeded,
      filesSkipped,
      foldersCreated,
      foldersReused,
      skippedSystemCount: payload.skippedSystemCount,
      errors,
    };
  }

  async uploadFiles(selectedFiles: File[]): Promise<{ succeeded: number; errors: string[] }> {
    const payload = buildUploadTreeFromFileList(selectedFiles, {
      filterSystemJunk: false,
    });
    const result = await this.uploadTree(payload);
    return {
      succeeded: result.filesSucceeded,
      errors: result.errors,
    };
  }

  async updateFile(
    id: string,
    payload: { name?: string; display_name?: string; folder_id?: string | null },
  ): Promise<string | null> {
    runInAction(() => {
      this.mutating = true;
    });

    try {
      const body: Record<string, unknown> = {};
      const nextDisplayName = payload.display_name ?? payload.name;
      if (nextDisplayName !== undefined) {
        body.display_name = nextDisplayName;
      }
      if (payload.folder_id !== undefined) {
        if (payload.folder_id === null) {
          body.folder_id = null;
        } else {
          const numericId = Number(payload.folder_id);
          body.folder_id = Number.isFinite(numericId) ? numericId : payload.folder_id;
        }
      }
      await apiClient.request(`/files/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body,
      });
      await this.loadDirectory(this.currentFolderId);
      return null;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          return 'Файл с таким именем уже существует в выбранной папке.';
        }
        if (err.status === 422) {
          return 'Некорректное имя файла.';
        }
        if (err.status === 404) {
          return 'Целевая папка не найдена.';
        }
      }
      return err instanceof Error ? err.message : 'Не удалось обновить файл.';
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
  }

  async deleteFile(id: string): Promise<string | null> {
    runInAction(() => {
      this.mutating = true;
    });

    try {
      await apiClient.request(`/files/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        responseType: 'void',
      });
      await this.loadDirectory(this.currentFolderId);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось удалить файл.';
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
  }

  async fetchFileContent(fileId: string, signal?: AbortSignal): Promise<Blob> {
    return apiClient.request<Blob>(
      `/files/${encodeURIComponent(fileId)}/content`,
      {
        method: 'GET',
        responseType: 'blob',
        signal,
      },
    );
  }

  private async fetchChildFoldersWithSignal(
    parentId: string | null,
    signal?: AbortSignal,
  ): Promise<FolderItem[]> {
    const foldersPath = parentId
      ? `/folders?parent_id=${encodeURIComponent(parentId)}`
      : '/folders';
    const rawFolders = await apiClient.request<unknown>(foldersPath, {
      method: 'GET',
      signal,
    });
    return normalizeList<Record<string, unknown>>(rawFolders).map(mapRawFolder);
  }

  private async fetchFolderFiles(
    folderId: string | null,
    signal?: AbortSignal,
  ): Promise<FileItem[]> {
    const filesPath = folderId
      ? `/files?folder_id=${encodeURIComponent(folderId)}`
      : '/files';
    const rawFiles = await apiClient.request<unknown>(filesPath, {
      method: 'GET',
      signal,
    });
    return normalizeList<Record<string, unknown>>(rawFiles).map(mapRawFile);
  }

  async downloadFile(file: FileItem): Promise<string | null> {
    runInAction(() => {
      this.downloadingId = file.id;
    });

    try {
      const blob = await apiClient.request<Blob>(
        `/files/${encodeURIComponent(file.id)}/content`,
        {
          method: 'GET',
          responseType: 'blob',
        },
      );

      const safeFilename = sanitizeArchiveSegment(file.name, 'download');
      triggerBlobDownload(blob, safeFilename);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось скачать файл.';
    } finally {
      runInAction(() => {
        this.downloadingId = null;
      });
    }
  }

  async downloadFolder(folder: FolderItem): Promise<ArchiveDownloadResult> {
    runInAction(() => {
      this.downloadingId = folder.id;
    });
    try {
      return await this.downloadSelection({
        folders: [folder],
        files: [],
        archiveName: folder.name,
      });
    } finally {
      runInAction(() => {
        this.downloadingId = null;
      });
    }
  }

  async downloadSelection(selection: {
    folders: FolderItem[];
    files: FileItem[];
    archiveName?: string;
  }): Promise<ArchiveDownloadResult> {
    if (selection.folders.length === 0 && selection.files.length === 0) {
      return { error: 'Выберите хотя бы один файл или папку.' };
    }

    if (selection.folders.length === 0 && selection.files.length === 1) {
      const err = await this.downloadFile(selection.files[0]);
      return { error: err, fileCount: err ? 0 : 1 };
    }

    if (this.downloadingArchive) {
      return { error: 'Дождитесь завершения текущего скачивания архива.' };
    }

    const controller = new AbortController();
    this.downloadAbortController = controller;

    const fallbackArchiveName =
      selection.folders.length === 1 && selection.files.length === 0
        ? selection.folders[0].name
        : this.breadcrumbs[this.breadcrumbs.length - 1]?.name || 'DMC_Archive';
    const archiveBase = sanitizeArchiveSegment(
      selection.archiveName ?? fallbackArchiveName,
      'DMC_Archive',
    );
    const label =
      selection.folders.length === 1 && selection.files.length === 0
        ? `Папка «${selection.folders[0].name}»`
        : `Выбранные объекты (${selection.folders.length + selection.files.length})`;

    runInAction(() => {
      this.downloadingArchive = true;
      this.downloadProgress = {
        phase: 'scanning',
        label,
        completed: 0,
        total: 0,
        currentName: '',
      };
    });

    try {
      const zipFolders: string[] = [];
      const fileEntries: Array<{ file: FileItem; zipPath: string }> = [];
      const rootUsedNames = new Set<string>();
      const visitedFolderIds = new Set<string>();

      const walkFolder = async (
        folder: FolderItem,
        parentPrefix: string,
        parentUsedNames: Set<string>,
      ): Promise<void> => {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (visitedFolderIds.has(folder.id)) return;
        visitedFolderIds.add(folder.id);

        const safeFolderName = deduplicateZipEntryName(
          sanitizeArchiveSegment(folder.name, 'folder'),
          parentUsedNames,
        );
        const currentPrefix = parentPrefix
          ? `${parentPrefix}/${safeFolderName}`
          : safeFolderName;

        zipFolders.push(currentPrefix);

        runInAction(() => {
          if (this.downloadProgress) {
            this.downloadProgress = {
              ...this.downloadProgress,
              currentName: currentPrefix,
            };
          }
        });

        const [childFolders, childFiles] = await Promise.all([
          this.fetchChildFoldersWithSignal(folder.id, controller.signal),
          this.fetchFolderFiles(folder.id, controller.signal),
        ]);

        const childUsedNames = new Set<string>();
        for (const file of childFiles) {
          const safeFileName = deduplicateZipEntryName(
            sanitizeArchiveSegment(file.name, 'file'),
            childUsedNames,
          );
          fileEntries.push({
            file,
            zipPath: `${currentPrefix}/${safeFileName}`,
          });
        }

        for (const subFolder of childFolders) {
          await walkFolder(subFolder, currentPrefix, childUsedNames);
        }
      };

      for (const file of selection.files) {
        const safeFileName = deduplicateZipEntryName(
          sanitizeArchiveSegment(file.name, 'file'),
          rootUsedNames,
        );
        fileEntries.push({
          file,
          zipPath: safeFileName,
        });
      }

      for (const folder of selection.folders) {
        await walkFolder(folder, '', rootUsedNames);
      }

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const zip = new JSZip();
      for (const dirPath of zipFolders) {
        zip.folder(dirPath);
      }

      const totalFiles = fileEntries.length;
      for (let i = 0; i < totalFiles; i += 1) {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const entry = fileEntries[i];
        runInAction(() => {
          this.downloadProgress = {
            phase: 'downloading',
            label,
            completed: i,
            total: totalFiles,
            currentName: entry.file.name,
          };
        });

        const blob = await this.fetchFileContent(entry.file.id, controller.signal);
        zip.file(entry.zipPath, blob);
      }

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      runInAction(() => {
        this.downloadProgress = {
          phase: 'packing',
          label,
          completed: totalFiles,
          total: totalFiles,
          currentName: `${archiveBase}.zip`,
        };
      });

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      triggerBlobDownload(zipBlob, `${archiveBase}.zip`);
      return { error: null, fileCount: totalFiles };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { error: null, cancelled: true };
      }
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Не удалось сформировать архив для скачивания.',
      };
    } finally {
      if (this.downloadAbortController === controller) {
        this.downloadAbortController = null;
      }
      runInAction(() => {
        this.downloadingArchive = false;
        this.downloadProgress = null;
      });
    }
  }
}
