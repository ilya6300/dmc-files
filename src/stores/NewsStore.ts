import { makeAutoObservable, runInAction } from 'mobx';
import { publicReq } from '../api/api.config';
import { ApiError, apiClient } from '../api/client';
import type { NewsItem, NewsTagItem, NewsVersionItem } from '../types/api';
import { extractNewsPlainText, hasValidNewsContent } from '../utils/newsBlocks';

function normalizeTagItem(raw: Record<string, unknown>): NewsTagItem | null {
  const id = Number(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!Number.isFinite(id) || !name) return null;
  return { id, name };
}

function normalizeVersionItem(raw: Record<string, unknown>): NewsVersionItem | null {
  const id = Number(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!Number.isFinite(id) || !name) return null;
  return { id, name };
}

function normalizeTagList(raw: unknown): NewsTagItem[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).tags ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => normalizeTagItem((entry ?? {}) as Record<string, unknown>))
    .filter((entry): entry is NewsTagItem => entry !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

function normalizeVersionList(raw: unknown): NewsVersionItem[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).versions ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => normalizeVersionItem((entry ?? {}) as Record<string, unknown>))
    .filter((entry): entry is NewsVersionItem => entry !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
}

function normalizeNewsItem(raw: Record<string, unknown>): NewsItem {
  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  const tags = rawTags
    .map((entry) => normalizeTagItem((entry ?? {}) as Record<string, unknown>))
    .filter((entry): entry is NewsTagItem => entry !== null);

  const version =
    raw.version && typeof raw.version === 'object'
      ? normalizeVersionItem(raw.version as Record<string, unknown>)
      : null;

  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    body: String(raw.body ?? raw.content ?? raw.text ?? ''),
    is_published: typeof raw.is_published === 'boolean' ? raw.is_published : undefined,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    author_name: typeof raw.author_name === 'string' ? raw.author_name : undefined,
    author_id: raw.author_id !== undefined && raw.author_id !== null ? String(raw.author_id) : undefined,
    tags,
    version,
  };
}

function normalizeNewsList(raw: unknown): NewsItem[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).news ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list.map((item) => normalizeNewsItem((item ?? {}) as Record<string, unknown>));
}

function buildNewsQueryPath(tagIds: number[], versionIds: number[]): string {
  const params = new URLSearchParams();
  for (const tagId of tagIds) {
    params.append('tag_id', String(tagId));
  }
  for (const versionId of versionIds) {
    params.append('version_id', String(versionId));
  }
  const qs = params.toString();
  return qs ? `/news?${qs}` : '/news';
}

function mapDictionaryError(
  err: unknown,
  entity: 'tag' | 'version',
  fallback: string,
): string {
  if (err instanceof ApiError) {
    const msg = err.message.toLowerCase();
    if (err.status === 409) {
      if (msg.includes('exists')) {
        return entity === 'tag'
          ? 'Тег с таким именем уже существует.'
          : 'Версия с таким именем уже существует.';
      }
      if (msg.includes('in use')) {
        return entity === 'tag'
          ? 'Тег используется в новостях. Сначала замените его в этих новостях, затем удалите.'
          : 'Версия указана в новостях. Сначала переведите эти новости на другую версию, затем удалите.';
      }
    }
    if (err.status === 404) {
      return entity === 'tag' ? 'Тег не найден.' : 'Версия не найдена.';
    }
    if (err.status === 422) {
      return 'Имя должно содержать от 1 до 255 символов.';
    }
    return err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

export class NewsStore {
  items: NewsItem[] = [];
  tags: NewsTagItem[] = [];
  versions: NewsVersionItem[] = [];
  selectedTagIds: number[] = [];
  selectedVersionIds: number[] = [];

  selectedArticle: NewsItem | null = null;
  publicArticle: NewsItem | null = null;
  searchQuery = '';

  loading = false;
  loadingDetail = false;
  loadingDictionaries = false;
  publicLoading = false;
  saving = false;
  savingDictionary = false;
  error: string | null = null;
  dictionaryError: string | null = null;
  publicError: string | null = null;

  private listAbortController: AbortController | null = null;
  private detailAbortController: AbortController | null = null;
  private publicAbortController: AbortController | null = null;
  private dictAbortController: AbortController | null = null;
  private listRequestId = 0;
  private detailRequestId = 0;
  private publicRequestId = 0;
  private dictRequestId = 0;

  constructor() {
    makeAutoObservable<
      NewsStore,
      | 'listAbortController'
      | 'detailAbortController'
      | 'publicAbortController'
      | 'dictAbortController'
      | 'listRequestId'
      | 'detailRequestId'
      | 'publicRequestId'
      | 'dictRequestId'
    >(this, {
      listAbortController: false,
      detailAbortController: false,
      publicAbortController: false,
      dictAbortController: false,
      listRequestId: false,
      detailRequestId: false,
      publicRequestId: false,
      dictRequestId: false,
    });
  }

  reset(): void {
    this.listAbortController?.abort();
    this.detailAbortController?.abort();
    this.dictAbortController?.abort();
    this.listAbortController = null;
    this.detailAbortController = null;
    this.dictAbortController = null;
    this.listRequestId += 1;
    this.detailRequestId += 1;
    this.dictRequestId += 1;
    this.items = [];
    this.tags = [];
    this.versions = [];
    this.selectedTagIds = [];
    this.selectedVersionIds = [];
    this.selectedArticle = null;
    this.searchQuery = '';
    this.loading = false;
    this.loadingDetail = false;
    this.loadingDictionaries = false;
    this.saving = false;
    this.savingDictionary = false;
    this.error = null;
    this.dictionaryError = null;
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
  }

  clearSelected(): void {
    this.selectedArticle = null;
  }

  get hasActiveFilters(): boolean {
    return (
      this.selectedTagIds.length > 0 ||
      this.selectedVersionIds.length > 0 ||
      this.searchQuery.trim().length > 0
    );
  }

  get filteredItems(): NewsItem[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.items;
    return this.items.filter((item) => {
      if (item.title.toLowerCase().includes(q)) return true;
      if (extractNewsPlainText(item.body).toLowerCase().includes(q)) return true;
      if (item.tags.some((tag) => tag.name.toLowerCase().includes(q))) return true;
      if (item.version?.name.toLowerCase().includes(q)) return true;
      return false;
    });
  }

  toggleTagFilter(tagId: number): void {
    if (this.selectedTagIds.includes(tagId)) {
      this.selectedTagIds = this.selectedTagIds.filter((id) => id !== tagId);
    } else {
      this.selectedTagIds = [...this.selectedTagIds, tagId];
    }
    void this.loadNews();
  }

  toggleVersionFilter(versionId: number): void {
    if (this.selectedVersionIds.includes(versionId)) {
      this.selectedVersionIds = this.selectedVersionIds.filter((id) => id !== versionId);
    } else {
      this.selectedVersionIds = [...this.selectedVersionIds, versionId];
    }
    void this.loadNews();
  }

  clearFilters(): void {
    const hadServerFilters =
      this.selectedTagIds.length > 0 || this.selectedVersionIds.length > 0;
    this.selectedTagIds = [];
    this.selectedVersionIds = [];
    this.searchQuery = '';
    if (hadServerFilters) {
      void this.loadNews();
    }
  }

  async loadDictionaries(): Promise<void> {
    this.dictAbortController?.abort();
    const controller = new AbortController();
    this.dictAbortController = controller;
    const reqId = ++this.dictRequestId;

    runInAction(() => {
      this.loadingDictionaries = true;
      this.dictionaryError = null;
    });

    try {
      const [rawTags, rawVersions] = await Promise.all([
        apiClient.request<unknown>('/news/tags', {
          method: 'GET',
          client: publicReq,
          skipAuth: true,
          skipAuthRefresh: true,
          signal: controller.signal,
        }),
        apiClient.request<unknown>('/news/versions', {
          method: 'GET',
          client: publicReq,
          skipAuth: true,
          skipAuthRefresh: true,
          signal: controller.signal,
        }),
      ]);

      if (reqId !== this.dictRequestId) return;
      runInAction(() => {
        this.tags = normalizeTagList(rawTags);
        this.versions = normalizeVersionList(rawVersions);
        const validTagIds = new Set(this.tags.map((t) => t.id));
        const validVersionIds = new Set(this.versions.map((v) => v.id));
        this.selectedTagIds = this.selectedTagIds.filter((id) => validTagIds.has(id));
        this.selectedVersionIds = this.selectedVersionIds.filter((id) =>
          validVersionIds.has(id),
        );
        this.loadingDictionaries = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.dictRequestId) return;
      runInAction(() => {
        this.loadingDictionaries = false;
        this.dictionaryError =
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить справочники тегов и версий.';
      });
    }
  }

  async createTag(
    name: string,
  ): Promise<{ item: NewsTagItem | null; error: string | null }> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 255) {
      return { item: null, error: 'Имя тега должно содержать от 1 до 255 символов.' };
    }

    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>('/news/tags', {
        method: 'POST',
        body: { name: trimmed },
      });
      const created = normalizeTagItem(raw ?? {});
      if (!created) {
        await this.loadDictionaries();
        return { item: null, error: 'Некорректный ответ сервера при создании тега.' };
      }
      runInAction(() => {
        const next = this.tags.filter((t) => t.id !== created.id);
        next.push(created);
        next.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        this.tags = next;
      });
      return { item: created, error: null };
    } catch (err) {
      return {
        item: null,
        error: mapDictionaryError(err, 'tag', 'Не удалось создать тег.'),
      };
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async renameTag(tagId: number, name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 255) {
      return 'Имя тега должно содержать от 1 до 255 символов.';
    }

    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>(
        `/news/tags/${encodeURIComponent(String(tagId))}`,
        {
          method: 'PATCH',
          body: { name: trimmed },
        },
      );
      const updated = normalizeTagItem(raw ?? {}) ?? { id: tagId, name: trimmed };
      runInAction(() => {
        this.tags = this.tags
          .map((t) => (t.id === updated.id ? updated : t))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        this.items = this.items.map((item) => ({
          ...item,
          tags: item.tags.map((t) => (t.id === updated.id ? updated : t)),
        }));
        if (this.selectedArticle) {
          this.selectedArticle = {
            ...this.selectedArticle,
            tags: this.selectedArticle.tags.map((t) =>
              t.id === updated.id ? updated : t,
            ),
          };
        }
      });
      await Promise.all([this.loadDictionaries(), this.loadNews()]);
      return null;
    } catch (err) {
      return mapDictionaryError(err, 'tag', 'Не удалось переименовать тег.');
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async deleteTag(tagId: number): Promise<string | null> {
    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      await apiClient.request(`/news/tags/${encodeURIComponent(String(tagId))}`, {
        method: 'DELETE',
        responseType: 'void',
      });
      runInAction(() => {
        this.tags = this.tags.filter((t) => t.id !== tagId);
        this.selectedTagIds = this.selectedTagIds.filter((id) => id !== tagId);
      });
      await Promise.all([this.loadDictionaries(), this.loadNews()]);
      return null;
    } catch (err) {
      return mapDictionaryError(err, 'tag', 'Не удалось удалить тег.');
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async createVersion(
    name: string,
  ): Promise<{ item: NewsVersionItem | null; error: string | null }> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 255) {
      return {
        item: null,
        error: 'Название версии должно содержать от 1 до 255 символов.',
      };
    }

    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>('/news/versions', {
        method: 'POST',
        body: { name: trimmed },
      });
      const created = normalizeVersionItem(raw ?? {});
      if (!created) {
        await this.loadDictionaries();
        return {
          item: null,
          error: 'Некорректный ответ сервера при создании версии.',
        };
      }
      runInAction(() => {
        const next = this.versions.filter((v) => v.id !== created.id);
        next.push(created);
        next.sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
        this.versions = next;
      });
      return { item: created, error: null };
    } catch (err) {
      return {
        item: null,
        error: mapDictionaryError(err, 'version', 'Не удалось создать версию.'),
      };
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async renameVersion(versionId: number, name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 255) {
      return 'Название версии должно содержать от 1 до 255 символов.';
    }

    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>(
        `/news/versions/${encodeURIComponent(String(versionId))}`,
        {
          method: 'PATCH',
          body: { name: trimmed },
        },
      );
      const updated = normalizeVersionItem(raw ?? {}) ?? {
        id: versionId,
        name: trimmed,
      };
      runInAction(() => {
        this.versions = this.versions
          .map((v) => (v.id === updated.id ? updated : v))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
        this.items = this.items.map((item) => ({
          ...item,
          version: item.version?.id === updated.id ? updated : item.version,
        }));
        if (this.selectedArticle?.version?.id === updated.id) {
          this.selectedArticle = {
            ...this.selectedArticle,
            version: updated,
          };
        }
      });
      await Promise.all([this.loadDictionaries(), this.loadNews()]);
      return null;
    } catch (err) {
      return mapDictionaryError(err, 'version', 'Не удалось переименовать версию.');
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async deleteVersion(versionId: number): Promise<string | null> {
    runInAction(() => {
      this.savingDictionary = true;
    });

    try {
      await apiClient.request(
        `/news/versions/${encodeURIComponent(String(versionId))}`,
        {
          method: 'DELETE',
          responseType: 'void',
        },
      );
      runInAction(() => {
        this.versions = this.versions.filter((v) => v.id !== versionId);
        this.selectedVersionIds = this.selectedVersionIds.filter(
          (id) => id !== versionId,
        );
      });
      await Promise.all([this.loadDictionaries(), this.loadNews()]);
      return null;
    } catch (err) {
      return mapDictionaryError(err, 'version', 'Не удалось удалить версию.');
    } finally {
      runInAction(() => {
        this.savingDictionary = false;
      });
    }
  }

  async loadNews(): Promise<void> {
    this.listAbortController?.abort();
    const controller = new AbortController();
    this.listAbortController = controller;
    const reqId = ++this.listRequestId;
    const path = buildNewsQueryPath(this.selectedTagIds, this.selectedVersionIds);

    runInAction(() => {
      this.loading = true;
      this.error = null;
    });

    try {
      const raw = await apiClient.request<unknown>(path, {
        method: 'GET',
        signal: controller.signal,
      });
      if (reqId !== this.listRequestId) return;
      runInAction(() => {
        this.items = normalizeNewsList(raw);
        this.loading = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.listRequestId) return;
      runInAction(() => {
        this.loading = false;
        this.error = err instanceof Error ? err.message : 'Не удалось загрузить новости.';
      });
    }
  }

  async openArticle(id: string): Promise<void> {
    this.detailAbortController?.abort();
    const controller = new AbortController();
    this.detailAbortController = controller;
    const reqId = ++this.detailRequestId;

    runInAction(() => {
      this.loadingDetail = true;
      this.error = null;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>(
        `/news/${encodeURIComponent(id)}`,
        { method: 'GET', signal: controller.signal },
      );
      if (reqId !== this.detailRequestId) return;
      runInAction(() => {
        this.selectedArticle = normalizeNewsItem(raw);
        this.loadingDetail = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.detailRequestId) return;
      runInAction(() => {
        this.loadingDetail = false;
        this.error = err instanceof Error ? err.message : 'Не удалось загрузить новость.';
      });
    }
  }

  async loadPublicArticle(id: string): Promise<void> {
    this.publicAbortController?.abort();
    const controller = new AbortController();
    this.publicAbortController = controller;
    const reqId = ++this.publicRequestId;

    runInAction(() => {
      this.publicLoading = true;
      this.publicError = null;
      this.publicArticle = null;
    });

    try {
      const raw = await apiClient.request<Record<string, unknown>>(
        `/news/${encodeURIComponent(id)}`,
        {
          method: 'GET',
          client: publicReq,
          skipAuth: true,
          skipAuthRefresh: true,
          signal: controller.signal,
        },
      );
      if (reqId !== this.publicRequestId) return;
      runInAction(() => {
        this.publicArticle = normalizeNewsItem(raw);
        this.publicLoading = false;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== this.publicRequestId) return;
      runInAction(() => {
        this.publicLoading = false;
        this.publicError = err instanceof Error ? err.message : 'Не удалось загрузить новость.';
      });
    }
  }

  async createArticle(payload: {
    title: string;
    body: string;
    tag_ids: number[];
    version_id: number | null;
    is_published?: boolean;
  }): Promise<string | null> {
    const title = payload.title.trim();
    const body = payload.body.trim();
    const uniqueTagIds = Array.from(new Set(payload.tag_ids));

    if (!title) {
      return 'Укажите обязательный заголовок новости.';
    }
    if (!hasValidNewsContent(body)) {
      return 'Добавьте хотя бы один блок: подзаголовок, текст или изображение.';
    }
    if (uniqueTagIds.length === 0) {
      return 'Выберите хотя бы один тег.';
    }
    if (payload.version_id === null || !Number.isFinite(payload.version_id)) {
      return 'Выберите версию ПО.';
    }

    runInAction(() => {
      this.saving = true;
    });

    try {
      await apiClient.request('/news', {
        method: 'POST',
        body: {
          title,
          body,
          is_published: payload.is_published ?? true,
          tag_ids: uniqueTagIds,
          version_id: payload.version_id,
        },
      });
      await this.loadNews();
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await this.loadDictionaries();
        return 'Выбранный тег или версия не найдены. Справочники обновлены — выберите актуальные значения.';
      }
      if (err instanceof ApiError && err.status === 422) {
        return 'Проверьте обязательные поля: заголовок, содержимое, хотя бы один тег и версию ПО.';
      }
      return err instanceof Error ? err.message : 'Не удалось опубликовать новость.';
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  async updateArticle(
    id: string,
    payload: {
      title: string;
      body: string;
      tag_ids: number[];
      version_id: number | null;
      is_published?: boolean;
    },
  ): Promise<string | null> {
    const title = payload.title.trim();
    const body = payload.body.trim();
    const uniqueTagIds = Array.from(new Set(payload.tag_ids));

    if (!title) {
      return 'Укажите обязательный заголовок новости.';
    }
    if (!hasValidNewsContent(body)) {
      return 'Добавьте хотя бы один блок: подзаголовок, текст или изображение.';
    }
    if (uniqueTagIds.length === 0) {
      return 'Выберите хотя бы один тег.';
    }
    if (payload.version_id === null || !Number.isFinite(payload.version_id)) {
      return 'Выберите версию ПО.';
    }

    runInAction(() => {
      this.saving = true;
    });

    try {
      const bodyPayload: Record<string, unknown> = {
        title,
        body,
        tag_ids: uniqueTagIds,
        version_id: payload.version_id,
      };
      if (payload.is_published !== undefined) {
        bodyPayload.is_published = payload.is_published;
      }

      const updated = await apiClient.request<Record<string, unknown>>(
        `/news/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: bodyPayload,
        },
      );
      await this.loadNews();
      runInAction(() => {
        if (this.selectedArticle?.id === id) {
          this.selectedArticle = updated
            ? normalizeNewsItem(updated)
            : {
                ...this.selectedArticle,
                title,
                body,
                tags: this.tags.filter((t) => uniqueTagIds.includes(t.id)),
                version:
                  this.versions.find((v) => v.id === payload.version_id) ??
                  this.selectedArticle.version,
              };
        }
      });
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await this.loadDictionaries();
        return 'Новость, тег или версия не найдены. Справочники обновлены — проверьте выбор.';
      }
      if (err instanceof ApiError && err.status === 422) {
        return 'Проверьте обязательные поля: заголовок, содержимое, хотя бы один тег и версию ПО.';
      }
      return err instanceof Error ? err.message : 'Не удалось обновить новость.';
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }
}
