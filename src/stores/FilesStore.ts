import { makeAutoObservable, runInAction } from 'mobx';
import { ApiError, apiClient } from '../api/client';
import type { FileItem, FolderBreadcrumb, FolderItem } from '../types/api';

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

export class FilesStore {
  currentFolderId: string | null = null;
  breadcrumbs: FolderBreadcrumb[] = [{ id: null, name: 'Корневой каталог' }];

  folders: FolderItem[] = [];
  files: FileItem[] = [];
  availableMoveFolders: FolderItem[] = [];

  searchQuery = '';
  loading = false;
  uploading = false;
  mutating = false;
  downloadingId: string | null = null;
  error: string | null = null;

  private directoryAbortController: AbortController | null = null;
  private directoryRequestId = 0;

  constructor() {
    makeAutoObservable<FilesStore, 'directoryAbortController' | 'directoryRequestId'>(this, {
      directoryAbortController: false,
      directoryRequestId: false,
    });
  }

  reset(): void {
    this.directoryAbortController?.abort();
    this.directoryAbortController = null;
    this.directoryRequestId += 1;
    this.currentFolderId = null;
    this.breadcrumbs = [{ id: null, name: 'Корневой каталог' }];
    this.folders = [];
    this.files = [];
    this.availableMoveFolders = [];
    this.searchQuery = '';
    this.loading = false;
    this.uploading = false;
    this.mutating = false;
    this.downloadingId = null;
    this.error = null;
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
        this.folders = normalizeList<Record<string, unknown>>(rawFolders).map((item) => ({
          id: String(item.id ?? ''),
          name: String(item.name ?? item.display_name ?? ''),
          parent_id:
            item.parent_id !== null && item.parent_id !== undefined
              ? String(item.parent_id)
              : null,
          created_at: typeof item.created_at === 'string' ? item.created_at : undefined,
          updated_at: typeof item.updated_at === 'string' ? item.updated_at : undefined,
        }));
        this.files = normalizeList<Record<string, unknown>>(rawFiles).map((item) => {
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
        });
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

  async uploadFiles(selectedFiles: File[]): Promise<{ succeeded: number; errors: string[] }> {
    const targetFolderId = this.currentFolderId;
    runInAction(() => {
      this.uploading = true;
    });

    let succeeded = 0;
    const errors: string[] = [];

    for (const file of selectedFiles) {
      const formData = new FormData();
      formData.append('upload', file);
      if (targetFolderId !== null) {
        formData.append('folder_id', targetFolderId);
      }

      try {
        await apiClient.request('/files', {
          method: 'POST',
          body: formData,
          isMultipart: true,
        });
        succeeded += 1;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 409) {
            errors.push(`«${file.name}»: файл с таким именем уже существует в папке.`);
            continue;
          }
          if (err.status === 422) {
            errors.push(`«${file.name}»: некорректное имя файла.`);
            continue;
          }
        }
        errors.push(`«${file.name}»: ${err instanceof Error ? err.message : 'ошибка загрузки.'}`);
      }
    }

    if (this.currentFolderId === targetFolderId) {
      await this.loadDirectory(targetFolderId);
    }
    runInAction(() => {
      this.uploading = false;
    });

    return { succeeded, errors };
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

      const safeFilename =
        file.name.replace(/[/\\\x00-\x1f\x7f]/g, '_').trim() || 'download';
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = safeFilename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось скачать файл.';
    } finally {
      runInAction(() => {
        this.downloadingId = null;
      });
    }
  }
}
