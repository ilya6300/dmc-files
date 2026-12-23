import React, { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Image as ImageIcon,
  Link2,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  Alert,
  Button,
  Divider,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Surface,
  useToast,
} from '@dmc-ui';
import { NewsBlocksRenderer } from '../components/news/NewsBlocksRenderer';
import { useStores } from '../stores/RootStore';
import type { NewsItem } from '../types/api';
import { formatDateTime } from '../utils/format';
import {
  countNewsImages,
  estimateReadingTime,
  extractNewsPlainText,
  getAuthorInitials,
  getNewsTagMeta,
  parseNewsDocument,
} from '../utils/newsBlocks';
import { NewsEditorView } from './NewsEditorView';

function safeFormattedDate(iso?: string): string | null {
  if (!iso) return null;
  const formatted = formatDateTime(iso);
  return formatted && formatted !== '—' ? formatted : null;
}

export const NewsView: React.FC = observer(() => {
  const { authStore, newsStore } = useStores();
  const { pushToast } = useToast();
  const canPublish = authStore.canPublishNews;

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<NewsItem | null>(null);

  useEffect(() => {
    void newsStore.loadNews();
  }, [newsStore]);

  const openCreatePage = () => {
    newsStore.clearSelected();
    setEditingArticle(null);
    setEditorOpen(true);
  };

  const openEditPage = (article: NewsItem) => {
    setEditingArticle(article);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingArticle(null);
  };

  const handleSave = async (payload: {
    title: string;
    body: string;
  }): Promise<string | null> => {
    const isEditing = Boolean(editingArticle);
    const err = editingArticle
      ? await newsStore.updateArticle(editingArticle.id, payload)
      : await newsStore.createArticle(payload);

    if (err) {
      return err;
    }

    setEditorOpen(false);
    setEditingArticle(null);
    pushToast({
      variant: 'success',
      title: isEditing ? 'Новость обновлена' : 'Новость опубликована',
    });
    return null;
  };

  const handleCopyLink = async (articleId: string) => {
    try {
      const basePath = import.meta.env.BASE_URL || '/';
      const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
      const shareUrl = `${window.location.origin}${normalizedBase}news/${encodeURIComponent(articleId)}`;
      await navigator.clipboard.writeText(shareUrl);
      pushToast({ variant: 'success', title: 'Ссылка скопирована' });
    } catch {
      pushToast({ variant: 'error', title: 'Не удалось скопировать ссылку' });
    }
  };

  // Dedicated Full-Page Create / Edit View
  if (editorOpen && canPublish) {
    return (
      <NewsEditorView
        article={editingArticle}
        saving={newsStore.saving}
        backLabel={newsStore.selectedArticle ? 'Назад к новости' : 'К списку новостей'}
        onCancel={closeEditor}
        onSubmit={handleSave}
      />
    );
  }

  // Article Detail View
  if (newsStore.selectedArticle) {
    const article = newsStore.selectedArticle;
    const doc = parseNewsDocument(article.body);
    const tagMeta = getNewsTagMeta(doc.tag);
    const displayDate = safeFormattedDate(article.updated_at ?? article.created_at);
    const isUpdated = Boolean(
      article.updated_at &&
        article.created_at &&
        article.updated_at !== article.created_at,
    );
    const readingTime = estimateReadingTime(doc.blocks);
    const authorInitials = getAuthorInitials(article.author_name);

    const currentIndex = newsStore.items.findIndex((i) => i.id === article.id);
    const prevArticle =
      currentIndex > 0 ? newsStore.items[currentIndex - 1] : null;
    const nextArticle =
      currentIndex >= 0 && currentIndex < newsStore.items.length - 1
        ? newsStore.items[currentIndex + 1]
        : null;

    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            leftIcon={<ArrowLeft className="w-4 h-4" />}
            onClick={() => newsStore.clearSelected()}
          >
            К списку новостей
          </Button>
          <div className="flex items-center gap-2">
            <IconButton
              label="Скопировать ссылку"
              variant="secondary"
              size="md"
              onClick={() => void handleCopyLink(article.id)}
            >
              <Link2 className="w-4 h-4" />
            </IconButton>
            {canPublish ? (
              <Button
                variant="secondary"
                leftIcon={<Pencil className="w-4 h-4" />}
                onClick={() => openEditPage(article)}
              >
                Редактировать
              </Button>
            ) : null}
          </div>
        </div>

        <Surface padding="lg">
          <article className="max-w-3xl mx-auto">
            {tagMeta ? (
              <div className="mb-3">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${tagMeta.badgeClass}`}
                >
                  {tagMeta.label}
                </span>
              </div>
            ) : null}

            <h1 className="font-display text-2xl sm:text-[32px] font-bold text-[var(--dmc-color-text-primary)] leading-[1.2] text-balance">
              {article.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
              {article.author_name ? (
                <div className="inline-flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2196f3]/20 text-[10px] font-bold text-[#42a5f5]">
                    {authorInitials}
                  </span>
                  <span className="font-medium text-[var(--dmc-color-text-primary)]">
                    {article.author_name}
                  </span>
                </div>
              ) : null}

              {displayDate ? (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 opacity-75" />
                  <span>
                    {isUpdated ? `Обновлено ${displayDate}` : displayDate}
                  </span>
                </span>
              ) : null}

              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 opacity-75" />
                <span>~{readingTime} мин чтения</span>
              </span>
            </div>

            <Divider className="my-6" />

            <NewsBlocksRenderer
              blocks={doc.blocks}
              emptyFallback={
                <p className="text-[14px] text-[var(--dmc-color-text-secondary)]">
                  Содержимое публикации отсутствует.
                </p>
              }
            />

            {prevArticle || nextArticle ? (
              <>
                <Divider className="mt-10 mb-6" />
                <nav
                  aria-label="Навигация по новостям"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {prevArticle ? (
                    <button
                      type="button"
                      onClick={() => void newsStore.openArticle(prevArticle.id)}
                      className="group flex flex-col items-start gap-1 rounded-[10px] border border-[var(--dmc-color-border)] px-4 py-3 text-left hover:border-[#2196f3]/60 hover:bg-[var(--dmc-color-surface-subtle)] transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dmc-color-text-secondary)]">
                        <ArrowLeft className="w-3 h-3" />
                        Предыдущая
                      </span>
                      <span className="text-[13px] font-semibold text-[var(--dmc-color-text-primary)] group-hover:text-[#42a5f5] line-clamp-1 transition-colors">
                        {prevArticle.title}
                      </span>
                    </button>
                  ) : (
                    <div className="hidden sm:block" />
                  )}

                  {nextArticle ? (
                    <button
                      type="button"
                      onClick={() => void newsStore.openArticle(nextArticle.id)}
                      className="group flex flex-col items-end gap-1 rounded-[10px] border border-[var(--dmc-color-border)] px-4 py-3 text-right hover:border-[#2196f3]/60 hover:bg-[var(--dmc-color-surface-subtle)] transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dmc-color-text-secondary)]">
                        Следующая
                        <ArrowRight className="w-3 h-3" />
                      </span>
                      <span className="text-[13px] font-semibold text-[var(--dmc-color-text-primary)] group-hover:text-[#42a5f5] line-clamp-1 transition-colors">
                        {nextArticle.title}
                      </span>
                    </button>
                  ) : null}
                </nav>
              </>
            ) : null}
          </article>
        </Surface>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Новости компании"
        description="Внутренние объявления, обновления регламентов и важные события."
        actions={
          <>
            <IconButton
              label="Обновить новости"
              variant="secondary"
              size="md"
              disabled={newsStore.loading}
              onClick={() => void newsStore.loadNews()}
            >
              <RefreshCw className={`w-4 h-4 ${newsStore.loading ? 'animate-spin' : ''}`} />
            </IconButton>
            {canPublish ? (
              <Button
                variant="primary"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={openCreatePage}
              >
                Создать новость
              </Button>
            ) : null}
          </>
        }
      />

      {newsStore.error ? <Alert variant="error" message={newsStore.error} /> : null}

      <Surface>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
          <span className="text-xs font-medium text-[var(--dmc-color-text-secondary)] tabular-nums">
            Публикаций: {newsStore.filteredItems.length}
          </span>
          <div className="w-full sm:w-72">
            <Input
              inputSize="sm"
              placeholder="Поиск по новостям…"
              value={newsStore.searchQuery}
              onChange={(e) => newsStore.setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </div>
        </div>

        <Divider />

        {newsStore.loading ? (
          <div className="divide-y divide-[var(--dmc-color-border)]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-5 space-y-2.5">
                <div className="h-3 w-40 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
                <div className="h-5 w-2/3 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
                <div className="h-4 w-full rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
              </div>
            ))}
          </div>
        ) : newsStore.filteredItems.length === 0 ? (
          <EmptyState
            icon={<Newspaper className="w-5 h-5" />}
            title={
              newsStore.searchQuery.trim()
                ? 'Публикации не найдены'
                : 'Новостей пока нет'
            }
            description={
              newsStore.searchQuery.trim()
                ? 'Попробуйте изменить текст запроса.'
                : canPublish
                  ? 'Опубликуйте первую корпоративную новость для сотрудников.'
                  : 'Здесь будут появляться объявления и новости компании.'
            }
            action={
              canPublish && !newsStore.searchQuery.trim() ? (
                <Button variant="primary" size="sm" onClick={openCreatePage}>
                  Создать новость
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-[var(--dmc-color-border)]">
            {newsStore.filteredItems.map((item) => {
              const doc = parseNewsDocument(item.body);
              const tagMeta = getNewsTagMeta(doc.tag);
              const excerpt = extractNewsPlainText(item.body);
              const imageCount = countNewsImages(item.body);
              const itemDate = safeFormattedDate(item.updated_at ?? item.created_at);
              const readingTime = estimateReadingTime(doc.blocks);

              return (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 px-5 py-5 hover:bg-[var(--dmc-color-surface-subtle)] transition-colors"
                >
                  <div
                    onClick={() => void newsStore.openArticle(item.id)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
                      {tagMeta ? (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${tagMeta.badgeClass}`}
                        >
                          {tagMeta.label}
                        </span>
                      ) : null}
                      {item.author_name ? <span>{item.author_name}</span> : null}
                      {itemDate ? (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 opacity-75" />
                          {itemDate}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 opacity-75" />
                        ~{readingTime} мин
                      </span>
                      {imageCount > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="w-3 h-3 opacity-75" />
                          {imageCount}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-2 font-display text-[17px] font-semibold text-[var(--dmc-color-text-primary)] hover:text-[#42a5f5] transition-colors">
                      {item.title}
                    </h2>
                    {excerpt ? (
                      <p className="mt-1.5 text-[14px] text-[var(--dmc-color-text-secondary)] line-clamp-2 leading-relaxed">
                        {excerpt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void newsStore.openArticle(item.id)}
                    >
                      Читать
                    </Button>
                    {canPublish ? (
                      <IconButton
                        label={`Редактировать «${item.title}»`}
                        variant="ghost"
                        onClick={() => openEditPage(item)}
                      >
                        <Pencil className="w-4 h-4" />
                      </IconButton>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Surface>
    </div>
  );
});
