import { makeAutoObservable, runInAction } from 'mobx';
import { publicReq } from '../api/api.config';
import { apiClient } from '../api/client';
import type { NewsItem } from '../types/api';
import { extractNewsPlainText, hasValidNewsContent } from '../utils/newsBlocks';

function normalizeNewsItem(raw: Record<string, unknown>): NewsItem {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    body: String(raw.body ?? raw.content ?? raw.text ?? ''),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    author_name: typeof raw.author_name === 'string' ? raw.author_name : undefined,
    author_id: raw.author_id !== undefined && raw.author_id !== null ? String(raw.author_id) : undefined,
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

export class NewsStore {
  items: NewsItem[] = [];
  selectedArticle: NewsItem | null = null;
  publicArticle: NewsItem | null = null;
  searchQuery = '';

  loading = false;
  loadingDetail = false;
  publicLoading = false;
  saving = false;
  error: string | null = null;
  publicError: string | null = null;

  private listAbortController: AbortController | null = null;
  private detailAbortController: AbortController | null = null;
  private publicAbortController: AbortController | null = null;
  private listRequestId = 0;
  private detailRequestId = 0;
  private publicRequestId = 0;

  constructor() {
    makeAutoObservable<
      NewsStore,
      | 'listAbortController'
      | 'detailAbortController'
      | 'publicAbortController'
      | 'listRequestId'
      | 'detailRequestId'
      | 'publicRequestId'
    >(this, {
      listAbortController: false,
      detailAbortController: false,
      publicAbortController: false,
      listRequestId: false,
      detailRequestId: false,
      publicRequestId: false,
    });
  }

  reset(): void {
    this.listAbortController?.abort();
    this.detailAbortController?.abort();
    this.listAbortController = null;
    this.detailAbortController = null;
    this.listRequestId += 1;
    this.detailRequestId += 1;
    this.items = [];
    this.selectedArticle = null;
    this.searchQuery = '';
    this.loading = false;
    this.loadingDetail = false;
    this.saving = false;
    this.error = null;
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
  }

  clearSelected(): void {
    this.selectedArticle = null;
  }

  get filteredItems(): NewsItem[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.items;
    return this.items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        extractNewsPlainText(item.body).toLowerCase().includes(q),
    );
  }

  async loadNews(): Promise<void> {
    this.listAbortController?.abort();
    const controller = new AbortController();
    this.listAbortController = controller;
    const reqId = ++this.listRequestId;

    runInAction(() => {
      this.loading = true;
      this.error = null;
    });

    try {
      const raw = await apiClient.request<unknown>('/news', {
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

  async createArticle(payload: { title: string; body: string }): Promise<string | null> {
    const title = payload.title.trim();
    const body = payload.body.trim();
    if (!title) {
      return 'Укажите обязательный заголовок новости.';
    }
    if (!hasValidNewsContent(body)) {
      return 'Добавьте хотя бы один блок: подзаголовок, текст или изображение.';
    }

    runInAction(() => {
      this.saving = true;
    });

    try {
      await apiClient.request('/news', {
        method: 'POST',
        body: { title, body },
      });
      await this.loadNews();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось опубликовать новость.';
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  async updateArticle(
    id: string,
    payload: { title: string; body: string },
  ): Promise<string | null> {
    const title = payload.title.trim();
    const body = payload.body.trim();
    if (!title) {
      return 'Укажите обязательный заголовок новости.';
    }
    if (!hasValidNewsContent(body)) {
      return 'Добавьте хотя бы один блок: подзаголовок, текст или изображение.';
    }

    runInAction(() => {
      this.saving = true;
    });

    try {
      const updated = await apiClient.request<Record<string, unknown>>(
        `/news/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: { title, body },
        },
      );
      await this.loadNews();
      runInAction(() => {
        if (this.selectedArticle?.id === id) {
          this.selectedArticle = updated
            ? normalizeNewsItem(updated)
            : { ...this.selectedArticle, title, body };
        }
      });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Не удалось обновить новость.';
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }
}
