import JSZip from 'jszip';
import { makeAutoObservable, runInAction } from 'mobx';
import { ApiError, apiClient } from '../api/client';
import config from '../config.json';
import type {
  ChunkedUploadInitResponse,
  ChunkedUploadStatusResponse,
  ChunkUploadResponse,
  DownloadLinkResponse,
  FileItem,
  FolderBreadcrumb,
  FolderItem,
} from '../types/api';
import {
  buildUploadTreeFromFileList,
  type UploadTreePayload,
} from '../utils/folderUpload';
import {
  buildUploadFingerprint,
  getSavedUploadSession,
  removeUploadSession,
  saveUploadSession,
} from '../utils/resumableUpload';
import { normalizeSha256, Sha256Hasher } from '../utils/sha256';

const CHUNKED_UPLOAD_THRESHOLD_BYTES = 10 * 1024 * 1024; // 10 MB
const DEFAULT_CHUNK_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CHUNK_RETRIES = 5;
const CHUNK_RETRY_BASE_DELAY_MS = 2_000;
const CHUNK_RETRY_MAX_DELAY_MS = 20_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function getChunkSize(
  chunkIndex: number,
  chunkSize: number,
  totalSize: number,
): number {
  const start = chunkIndex * chunkSize;
  const end = Math.min(start + chunkSize, totalSize);
  return Math.max(0, end - start);
}

function isRetryableChunkError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.status === 0 ||
    err.status === 408 ||
    err.status === 429 ||
    err.status >= 500
  );
}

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
  loadedBytes?: number;
  totalBytes?: number;
  speedBps?: number;
  etaSeconds?: number;
}

const BLOB_STREAM_FALLBACK_LIMIT_BYTES = 150 * 1024 * 1024; // 150 MB
const PROGRESS_THROTTLE_MS = 200;
const MAX_DOWNLOAD_RESUME_RETRIES = 5;
const DOWNLOAD_RETRY_BASE_DELAY_MS = 1_500;
const DOWNLOAD_RETRY_MAX_DELAY_MS = 15_000;
const BLOB_REVOKE_DELAY_MS = 60_000;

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
    sha256: normalizeSha256(item.sha256 as string | null | undefined),
    uploaded_by_id:
      item.uploaded_by_id !== null && item.uploaded_by_id !== undefined
        ? String(item.uploaded_by_id)
        : undefined,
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
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), BLOB_REVOKE_DELAY_MS);
}

function triggerDirectDownload(url: string, filename: string): void {
  const parsed = new URL(url, config.SUB_API_BASE_URL);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Получена некорректная ссылка на скачивание.');
  }
  const anchor = document.createElement('a');
  anchor.href = parsed.toString();
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export interface ClipboardItem {
  kind: 'file' | 'folder';
  id: string;
  name: string;
  sourceFolderId: string | null;
}

export interface MoveItemsResult {
  moved: number;
  skipped: number;
  errors: string[];
}

const TREE_ROOT_KEY = '__ROOT__';

function toTreeKey(parentId: string | null): string {
  return parentId ?? TREE_ROOT_KEY;
}

export class FilesStore {
  currentFolderId: string | null = null;
  breadcrumbs: FolderBreadcrumb[] = [{ id: null, name: 'Корневой каталог' }];

  folders: FolderItem[] = [];
  files: FileItem[] = [];
  availableMoveFolders: FolderItem[] = [];

  treeChildren: Record<string, FolderItem[]> = {};
  treeLoaded: Record<string, boolean> = {};
  treeLoading: Record<string, boolean> = {};
  treeExpanded: Record<string, boolean> = {};
  clipboard: ClipboardItem[] = [];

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
    this.treeChildren = {};
    this.treeLoaded = {};
    this.treeLoading = {};
    this.treeExpanded = {};
    this.clipboard = [];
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
        const nextFolders = normalizeList<Record<string, unknown>>(rawFolders).map(mapRawFolder);
        this.folders = nextFolders;
        this.files = normalizeList<Record<string, unknown>>(rawFiles).map(mapRawFile);
        const key = toTreeKey(folderId);
        this.treeChildren[key] = nextFolders;
        this.treeLoaded[key] = true;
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

  setClipboard(items: ClipboardItem[]): void {
    this.clipboard = items;
  }

  clearClipboard(): void {
    this.clipboard = [];
  }

  isInClipboard(kind: 'file' | 'folder', id: string): boolean {
    return this.clipboard.some((item) => item.kind === kind && item.id === id);
  }

  private findFolderInTree(folderId: string): FolderItem | null {
    for (const list of Object.values(this.treeChildren)) {
      const found = list.find((f) => f.id === folderId);
      if (found) return found;
    }
    return this.folders.find((f) => f.id === folderId) ?? null;
  }

  isDescendantFolder(candidateId: string, ancestorId: string): boolean {
    let currentId: string | null = candidateId;
    const visited = new Set<string>();
    while (currentId && !visited.has(currentId)) {
      if (currentId === ancestorId) return true;
      visited.add(currentId);
      const folder = this.findFolderInTree(currentId);
      currentId = folder?.parent_id ?? null;
    }
    return false;
  }

  getBreadcrumbPathForFolder(folderId: string | null): FolderBreadcrumb[] {
    const root: FolderBreadcrumb = { id: null, name: 'Корневой каталог' };
    if (folderId === null) return [root];

    const chain: FolderBreadcrumb[] = [];
    let currentId: string | null = folderId;
    const visited = new Set<string>();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const folder = this.findFolderInTree(currentId);
      if (!folder) {
        chain.push({ id: currentId, name: 'Папка' });
        break;
      }
      chain.push({ id: folder.id, name: folder.name });
      currentId = folder.parent_id;
    }
    chain.reverse();
    return [root, ...chain];
  }

  async loadTreeChildren(parentId: string | null, force = false): Promise<void> {
    const key = toTreeKey(parentId);
    if (!force && (this.treeLoaded[key] || this.treeLoading[key])) {
      return;
    }

    runInAction(() => {
      this.treeLoading[key] = true;
    });

    try {
      const children = await this.fetchChildFolders(parentId);
      runInAction(() => {
        this.treeChildren[key] = children;
        this.treeLoaded[key] = true;
      });
    } catch {
      // Keep tree usable even if expanding a single folder fails
    } finally {
      runInAction(() => {
        this.treeLoading[key] = false;
      });
    }
  }

  async ensureTreeRootLoaded(): Promise<void> {
    await this.loadTreeChildren(null, false);
  }

  async toggleTreeFolder(folderId: string): Promise<void> {
    const nextExpanded = !this.treeExpanded[folderId];
    runInAction(() => {
      this.treeExpanded[folderId] = nextExpanded;
    });
    if (nextExpanded) {
      await this.loadTreeChildren(folderId, false);
    }
  }

  async expandTreeFolder(folderId: string): Promise<void> {
    if (!this.treeExpanded[folderId]) {
      runInAction(() => {
        this.treeExpanded[folderId] = true;
      });
    }
    await this.loadTreeChildren(folderId, false);
  }

  async navigateToFolderFromTree(folderId: string | null): Promise<void> {
    const nextBreadcrumbs = this.getBreadcrumbPathForFolder(folderId);
    runInAction(() => {
      this.breadcrumbs = nextBreadcrumbs;
      this.searchQuery = '';
    });
    // Ensure ancestors are expanded
    for (const crumb of nextBreadcrumbs) {
      if (crumb.id !== null && crumb.id !== folderId) {
        runInAction(() => {
          this.treeExpanded[crumb.id!] = true;
        });
      }
    }
    await this.loadDirectory(folderId);
  }

  private async refreshTreeKeys(parentIds: Array<string | null>): Promise<void> {
    const uniqueKeys = new Map<string, string | null>();
    for (const pid of parentIds) {
      uniqueKeys.set(toTreeKey(pid), pid);
    }
    await Promise.all(
      Array.from(uniqueKeys.entries()).map(async ([key, pid]) => {
        if (key === TREE_ROOT_KEY || this.treeLoaded[key] || this.treeExpanded[key]) {
          await this.loadTreeChildren(pid, true);
        }
      }),
    );
  }

  async moveItems(
    items: ClipboardItem[],
    targetFolderId: string | null,
  ): Promise<MoveItemsResult> {
    if (items.length === 0) {
      return { moved: 0, skipped: 0, errors: [] };
    }

    runInAction(() => {
      this.mutating = true;
    });

    let moved = 0;
    let skipped = 0;
    const errors: string[] = [];
    const affectedParents: Array<string | null> = [targetFolderId, this.currentFolderId];

    const normalizedTargetId =
      targetFolderId === null
        ? null
        : Number.isFinite(Number(targetFolderId))
          ? Number(targetFolderId)
          : targetFolderId;

    try {
      for (const item of items) {
        if (item.sourceFolderId === targetFolderId) {
          skipped += 1;
          continue;
        }
        if (
          item.kind === 'folder' &&
          (item.id === targetFolderId ||
            (targetFolderId !== null && this.isDescendantFolder(targetFolderId, item.id)))
        ) {
          errors.push(`«${item.name}»: нельзя переместить папку саму в себя или во вложенную папку.`);
          continue;
        }

        try {
          if (item.kind === 'folder') {
            await apiClient.request(`/folders/${encodeURIComponent(item.id)}`, {
              method: 'PATCH',
              body: { parent_id: normalizedTargetId },
            });
            affectedParents.push(item.sourceFolderId);
          } else {
            await apiClient.request(`/files/${encodeURIComponent(item.id)}`, {
              method: 'PATCH',
              body: { folder_id: normalizedTargetId },
            });
          }
          moved += 1;
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            errors.push(`«${item.name}»: объект с таким именем уже существует в целевой папке.`);
          } else if (err instanceof ApiError && err.status === 404) {
            errors.push(`«${item.name}»: целевая папка не найдена.`);
          } else {
            errors.push(
              `«${item.name}»: ${err instanceof Error ? err.message : 'не удалось переместить.'}`,
            );
          }
        }
      }

      if (moved > 0) {
        await this.loadDirectory(this.currentFolderId);
        await this.refreshTreeKeys(affectedParents);
      }

      return { moved, skipped, errors };
    } finally {
      runInAction(() => {
        this.mutating = false;
      });
    }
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
      const parentsToRefresh: Array<string | null> = [this.currentFolderId];
      if (payload.parent_id !== undefined) {
        parentsToRefresh.push(payload.parent_id);
      }
      void this.refreshTreeKeys(parentsToRefresh);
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
      void this.refreshTreeKeys([this.currentFolderId]);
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

  private async uploadChunkWithRetry(
    uploadId: string,
    chunkIndex: number,
    chunkBlob: Blob,
    onProgress: (chunkLoaded: number) => void,
  ): Promise<void> {
    let attempt = 0;
    while (true) {
      try {
        await apiClient.request<ChunkUploadResponse>(
          `/files/uploads/${encodeURIComponent(uploadId)}/chunks/${chunkIndex}`,
          {
            method: 'PUT',
            body: chunkBlob,
            headers: {
              'Content-Type': 'application/octet-stream',
            },
            onUploadProgress: (loaded) => {
              onProgress(Math.min(loaded, chunkBlob.size));
            },
          },
        );
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        if (attempt < MAX_CHUNK_RETRIES && isRetryableChunkError(err)) {
          attempt += 1;
          const delayMs = Math.min(
            CHUNK_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1),
            CHUNK_RETRY_MAX_DELAY_MS,
          );
          onProgress(0);
          await sleep(delayMs);
          continue;
        }
        throw err;
      }
    }
  }

  private async uploadFileChunked(
    file: File,
    destFolderId: string | null,
    onProgress: (loaded: number, total?: number) => void,
  ): Promise<void> {
    const fingerprint = buildUploadFingerprint(file, destFolderId);
    const saved = getSavedUploadSession(fingerprint);

    let uploadId: string | null = null;
    let chunkSize = DEFAULT_CHUNK_SIZE_BYTES;
    let totalChunks = Math.ceil(file.size / chunkSize);
    const uploadedSet = new Set<number>();

    if (saved) {
      try {
        const status = await apiClient.request<ChunkedUploadStatusResponse>(
          `/files/uploads/${encodeURIComponent(saved.uploadId)}`,
          { method: 'GET' },
        );
        if (status.status === 'completed') {
          removeUploadSession(fingerprint);
          onProgress(file.size, file.size);
          return;
        }
        if (
          status.status === 'in_progress' &&
          status.chunk_size > 0 &&
          status.total_chunks > 0 &&
          (status.size_bytes === undefined || status.size_bytes === file.size)
        ) {
          uploadId = status.upload_id;
          chunkSize = status.chunk_size;
          totalChunks = status.total_chunks;
          for (const idx of status.uploaded_chunks ?? []) {
            if (idx >= 0 && idx < totalChunks) {
              uploadedSet.add(idx);
            }
          }
          saveUploadSession(fingerprint, { uploadId, chunkSize, totalChunks });
        } else {
          removeUploadSession(fingerprint);
        }
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 404 || err.status === 410)
        ) {
          removeUploadSession(fingerprint);
        } else {
          throw err;
        }
      }
    }

    if (!uploadId) {
      const initResponse = await apiClient.request<ChunkedUploadInitResponse>(
        '/files/uploads',
        {
          method: 'POST',
          body: {
            filename: file.name,
            size_bytes: file.size,
            folder_id: destFolderId !== null ? toApiFolderId(destFolderId) : null,
            mime_type: file.type || null,
            chunk_size: DEFAULT_CHUNK_SIZE_BYTES,
          },
        },
      );
      uploadId = initResponse.upload_id;
      chunkSize =
        initResponse.chunk_size > 0
          ? initResponse.chunk_size
          : DEFAULT_CHUNK_SIZE_BYTES;
      totalChunks =
        initResponse.total_chunks > 0
          ? initResponse.total_chunks
          : Math.ceil(file.size / chunkSize);
      for (const idx of initResponse.uploaded_chunks ?? []) {
        if (idx >= 0 && idx < totalChunks) {
          uploadedSet.add(idx);
        }
      }
      saveUploadSession(fingerprint, { uploadId, chunkSize, totalChunks });
    }

    let completedBytes = 0;
    for (const idx of uploadedSet) {
      completedBytes += getChunkSize(idx, chunkSize, file.size);
    }
    onProgress(completedBytes, file.size);

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
      if (uploadedSet.has(chunkIndex)) {
        continue;
      }

      const start = chunkIndex * chunkSize;
      const end = Math.min(start + chunkSize, file.size);
      const chunkBlob = file.slice(start, end);

      try {
        await this.uploadChunkWithRetry(
          uploadId,
          chunkIndex,
          chunkBlob,
          (chunkLoaded) => {
            onProgress(completedBytes + chunkLoaded, file.size);
          },
        );
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 404 || err.status === 410)
        ) {
          removeUploadSession(fingerprint);
        }
        throw err;
      }

      uploadedSet.add(chunkIndex);
      completedBytes += chunkBlob.size;
      onProgress(completedBytes, file.size);
      saveUploadSession(fingerprint, { uploadId, chunkSize, totalChunks });
    }

    try {
      await apiClient.request(
        `/files/uploads/${encodeURIComponent(uploadId)}/complete`,
        {
          method: 'POST',
        },
      );
      removeUploadSession(fingerprint);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 404 ||
          err.status === 409 ||
          err.status === 410 ||
          err.status === 422)
      ) {
        removeUploadSession(fingerprint);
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

      const reportFileProgress = (loaded: number, total?: number) => {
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
      };

      try {
        if (file.size > CHUNKED_UPLOAD_THRESHOLD_BYTES) {
          await this.uploadFileChunked(file, destFolderId, reportFileProgress);
        } else {
          const formData = new FormData();
          formData.append('upload', file);
          if (destFolderId !== null) {
            formData.append('folder_id', destFolderId);
          }
          await apiClient.request('/files', {
            method: 'POST',
            body: formData,
            isMultipart: true,
            onUploadProgress: reportFileProgress,
          });
        }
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
    const safeFilename = sanitizeArchiveSegment(file.name, 'download');
    const knownSize = file.size ?? file.size_bytes;
    const expectedMetaSha256 = normalizeSha256(file.sha256);

    const controller = new AbortController();
    this.downloadAbortController?.abort();
    this.downloadAbortController = controller;

    runInAction(() => {
      this.downloadingId = file.id;
    });

    try {
      const link = await apiClient.request<DownloadLinkResponse>(
        `/files/${encodeURIComponent(file.id)}/download-link`,
        {
          method: 'POST',
          signal: controller.signal,
        },
      );

      if (!link?.url || typeof link.url !== 'string') {
        return 'Сервер не вернул ссылку на скачивание.';
      }

      const parsed = new URL(link.url, config.SUB_API_BASE_URL);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return 'Получена некорректная ссылка на скачивание.';
      }
      const resolvedUrl = parsed.toString();

      const canStreamToBlob =
        knownSize === undefined || knownSize <= BLOB_STREAM_FALLBACK_LIMIT_BYTES;

      if (!canStreamToBlob) {
        triggerDirectDownload(resolvedUrl, safeFilename);
        return null;
      }

      let response: Response;
      try {
        response = await fetch(resolvedUrl, { signal: controller.signal });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Typically CORS missing on direct download URL -> fall back to browser link
        // which downloads straight to the default Downloads folder and auto-renames duplicates.
        triggerDirectDownload(resolvedUrl, safeFilename);
        return null;
      }

      if (!response.ok) {
        if (response.status === 401) {
          return 'Ссылка на скачивание истекла или недействительна. Попробуйте скачать файл ещё раз.';
        }
        if (response.status === 404) {
          return 'Файл не найден на сервере.';
        }
        if (response.status >= 500) {
          return 'Файл на сервере повреждён или обрезан.';
        }
        return `Не удалось скачать файл (HTTP ${response.status}).`;
      }

      if (!response.body?.getReader) {
        triggerDirectDownload(resolvedUrl, safeFilename);
        return null;
      }

      const headerLength = Number(response.headers.get('content-length') ?? '');
      let totalBytes =
        Number.isFinite(headerLength) && headerLength > 0
          ? headerLength
          : knownSize !== undefined && knownSize > 0
            ? knownSize
            : 0;
      const headerSha256 = normalizeSha256(response.headers.get('x-file-sha256'));
      const etagSha256 = normalizeSha256(response.headers.get('etag'));
      const contentType =
        response.headers.get('content-type') ||
        file.mime_type ||
        'application/octet-stream';

      let blobChunks: Uint8Array<ArrayBuffer>[] = [];
      let hasher = new Sha256Hasher();
      let loadedBytes = 0;
      const startedAt = performance.now();
      let lastReportAt = 0;
      let smoothedSpeed = 0;

      const publishProgress = (force = false) => {
        const now = performance.now();
        if (!force && now - lastReportAt < PROGRESS_THROTTLE_MS) return;
        lastReportAt = now;

        const elapsedSec = Math.max(0.001, (now - startedAt) / 1000);
        const instantSpeed = loadedBytes / elapsedSec;
        smoothedSpeed =
          smoothedSpeed > 0
            ? smoothedSpeed * 0.7 + instantSpeed * 0.3
            : instantSpeed;
        const etaSeconds =
          totalBytes > 0 && smoothedSpeed > 0
            ? Math.max(0, (totalBytes - loadedBytes) / smoothedSpeed)
            : undefined;

        runInAction(() => {
          this.downloadProgress = {
            phase: 'downloading',
            label: safeFilename,
            completed: loadedBytes,
            total: totalBytes,
            currentName: safeFilename,
            loadedBytes,
            totalBytes: totalBytes > 0 ? totalBytes : undefined,
            speedBps: smoothedSpeed > 0 ? smoothedSpeed : undefined,
            etaSeconds,
          };
        });
      };

      const readResponseStream = async (resp: Response): Promise<void> => {
        const streamReader = resp.body?.getReader();
        if (!streamReader) {
          throw new Error('Браузер не поддерживает потоковое чтение ответа.');
        }
        while (true) {
          const { done, value } = await streamReader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          hasher.update(value);
          blobChunks.push(value);
          loadedBytes += value.byteLength;
          publishProgress(false);
        }
      };

      publishProgress(true);

      let resumeAttempt = 0;
      let activeResponse: Response = response;
      while (true) {
        try {
          await readResponseStream(activeResponse);
          if (totalBytes > 0 && loadedBytes < totalBytes) {
            throw new Error('Передача файла прервалась до завершения.');
          }
          break;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            throw err;
          }
          const canResume =
            loadedBytes > 0 &&
            (totalBytes === 0 || loadedBytes < totalBytes) &&
            resumeAttempt < MAX_DOWNLOAD_RESUME_RETRIES;
          if (!canResume) {
            throw err;
          }

          resumeAttempt += 1;
          const delayMs = Math.min(
            DOWNLOAD_RETRY_BASE_DELAY_MS * 2 ** (resumeAttempt - 1),
            DOWNLOAD_RETRY_MAX_DELAY_MS,
          );
          await sleep(delayMs);

          const resumeResponse = await fetch(resolvedUrl, {
            headers: {
              Range: `bytes=${loadedBytes}-`,
            },
            signal: controller.signal,
          });

          if (!resumeResponse.ok) {
            if (resumeResponse.status === 401) {
              return 'Ссылка на скачивание истекла или недействительна. Попробуйте скачать файл ещё раз.';
            }
            if (resumeResponse.status === 404) {
              return 'Файл не найден на сервере.';
            }
            if (resumeResponse.status >= 500) {
              return 'Файл на сервере повреждён или обрезан.';
            }
            return `Не удалось докачать файл (HTTP ${resumeResponse.status}).`;
          }

          if (resumeResponse.status === 200) {
            // Server ignored Range and returned the full file from byte 0.
            blobChunks = [];
            hasher = new Sha256Hasher();
            loadedBytes = 0;
            const fullLen = Number(resumeResponse.headers.get('content-length') ?? '');
            if (Number.isFinite(fullLen) && fullLen > 0) {
              totalBytes = fullLen;
            }
          } else if (resumeResponse.status !== 206) {
            return `Сервер вернул неожиданный статус при докачке (HTTP ${resumeResponse.status}).`;
          }

          activeResponse = resumeResponse;
        }
      }

      if (knownSize !== undefined && knownSize > 0 && loadedBytes === 0) {
        return 'Получен пустой файл (0 байт). Попробуйте скачать файл повторно.';
      }
      if (totalBytes > 0 && loadedBytes !== totalBytes) {
        return `Файл скачался не полностью (${loadedBytes} из ${totalBytes} байт). Попробуйте скачать ещё раз.`;
      }

      const actualSha256 = hasher.digestHex();
      if (expectedMetaSha256 && actualSha256 !== expectedMetaSha256) {
        return 'Контрольная сумма SHA-256 не совпадает с метаданными файла. Файл не сохранён — попробуйте скачать повторно.';
      }
      if (headerSha256 && actualSha256 !== headerSha256) {
        return 'Контрольная сумма SHA-256 не совпадает с заголовком X-File-SHA256. Файл не сохранён — попробуйте скачать повторно.';
      }
      if (!headerSha256 && etagSha256 && actualSha256 !== etagSha256) {
        return 'Контрольная сумма SHA-256 не совпадает с ETag ответа. Файл не сохранён — попробуйте скачать повторно.';
      }

      const blob = new Blob(blobChunks, { type: contentType });
      triggerBlobDownload(blob, safeFilename);
      publishProgress(true);
      return null;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      return err instanceof Error ? err.message : 'Не удалось скачать файл.';
    } finally {
      if (this.downloadAbortController === controller) {
        this.downloadAbortController = null;
      }
      runInAction(() => {
        this.downloadingId = null;
        this.downloadProgress = null;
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
