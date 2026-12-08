import React, { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, Newspaper, Pencil, Plus, RefreshCw, Search } from 'lucide-react';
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
  extractNewsPlainText,
  parseNewsBody,
} from '../utils/newsBlocks';
import { NewsEditorView } from './NewsEditorView';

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
    const blocks = parseNewsBody(article.body);

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <Button
            variant="ghost"
            leftIcon={<ArrowLeft className="w-4 h-4" />}
            onClick={() => newsStore.clearSelected()}
          >
            К списку новостей
          </Button>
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

        <Surface padding="lg">
          <article className="max-w-3xl mx-auto">
            <div className="flex items-center gap-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
              {article.author_name ? (
                <>
                  <span>{article.author_name}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{formatDateTime(article.updated_at ?? article.created_at)}</span>
            </div>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[var(--dmc-color-title)] leading-tight text-balance">
              {article.title}
            </h1>
            <Divider className="my-6" />
            <NewsBlocksRenderer
              blocks={blocks}
              emptyFallback={
                <p className="text-[14px] text-[var(--dmc-color-text-secondary)]">
                  Содержимое публикации отсутствует.
                </p>
              }
            />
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
              const excerpt = extractNewsPlainText(item.body);
              const imageCount = countNewsImages(item.body);

              return (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 px-5 py-5 hover:bg-[var(--dmc-color-surface-subtle)] transition-colors"
                >
                  <div
                    onClick={() => void newsStore.openArticle(item.id)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center flex-wrap gap-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
                      {item.author_name ? (
                        <>
                          <span>{item.author_name}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      ) : null}
                      <span>{formatDateTime(item.updated_at ?? item.created_at)}</span>
                      {imageCount > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Изображений: {imageCount}</span>
                        </>
                      ) : null}
                    </div>
                    <h2 className="mt-1.5 font-display text-[16px] font-semibold text-[var(--dmc-color-title)] hover:text-[#2196f3] transition-colors">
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
