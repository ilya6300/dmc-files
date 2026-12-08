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
  SideDrawer,
  Surface,
  Textarea,
  useToast,
} from '@dmc-ui';
import { useStores } from '../stores/RootStore';
import type { NewsItem } from '../types/api';
import { formatDateTime } from '../utils/format';

export const NewsView: React.FC = observer(() => {
  const { authStore, newsStore } = useStores();
  const { pushToast } = useToast();
  const canPublish = authStore.canPublishNews;

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<NewsItem | null>(null);

  useEffect(() => {
    void newsStore.loadNews();
  }, [newsStore]);

  const openCreateModal = () => {
    setEditingArticle(null);
    setEditorOpen(true);
  };

  const openEditModal = (article: NewsItem) => {
    setEditingArticle(article);
    setEditorOpen(true);
  };

  const handleSave = async (payload: { title: string; body: string }): Promise<string | null> => {
    const err = editingArticle
      ? await newsStore.updateArticle(editingArticle.id, payload)
      : await newsStore.createArticle(payload);

    if (err) {
      return err;
    }

    setEditorOpen(false);
    pushToast({
      variant: 'success',
      title: editingArticle ? 'Новость обновлена' : 'Новость опубликована',
    });
    return null;
  };

  // Article Detail View
  if (newsStore.selectedArticle) {
    const article = newsStore.selectedArticle;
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
              onClick={() => openEditModal(article)}
            >
              Редактировать
            </Button>
          ) : null}
        </div>

        <Surface padding="lg">
          <article className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
              {article.author_name ? (
                <>
                  <span>{article.author_name}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{formatDateTime(article.updated_at ?? article.created_at)}</span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[var(--dmc-color-title)] leading-snug">
              {article.title}
            </h1>
            <Divider className="my-5" />
            <div className="text-[14px] text-[var(--dmc-color-text-primary)] leading-relaxed whitespace-pre-wrap">
              {article.body}
            </div>
          </article>
        </Surface>

        <NewsEditorModal
          open={editorOpen}
          article={editingArticle}
          saving={newsStore.saving}
          onClose={() => setEditorOpen(false)}
          onSubmit={handleSave}
        />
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
                onClick={openCreateModal}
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
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  Создать новость
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-[var(--dmc-color-border)]">
            {newsStore.filteredItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 px-5 py-5 hover:bg-[var(--dmc-color-surface-subtle)] transition-colors"
              >
                <div
                  onClick={() => void newsStore.openArticle(item.id)}
                  className="min-w-0 flex-1 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
                    {item.author_name ? (
                      <>
                        <span>{item.author_name}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    ) : null}
                    <span>{formatDateTime(item.updated_at ?? item.created_at)}</span>
                  </div>
                  <h2 className="mt-1.5 font-display text-[16px] font-semibold text-[var(--dmc-color-title)] hover:text-[#2196f3] transition-colors">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-[14px] text-[var(--dmc-color-text-secondary)] line-clamp-2 leading-relaxed">
                    {item.body}
                  </p>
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
                      onClick={() => openEditModal(item)}
                    >
                      <Pencil className="w-4 h-4" />
                    </IconButton>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Surface>

      <NewsEditorModal
        open={editorOpen}
        article={editingArticle}
        saving={newsStore.saving}
        onClose={() => setEditorOpen(false)}
        onSubmit={handleSave}
      />
    </div>
  );
});

interface NewsEditorModalProps {
  open: boolean;
  article: NewsItem | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: { title: string; body: string }) => Promise<string | null>;
}

const NewsEditorModal: React.FC<NewsEditorModalProps> = ({
  open,
  article,
  saving,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(article?.title ?? '');
      setBody(article?.body ?? '');
      setError(null);
    }
  }, [open, article]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const err = await onSubmit({ title, body });
    if (err) setError(err);
  };

  const editing = Boolean(article);

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={editing ? 'Редактирование новости' : 'Новая публикация'}
      description="Укажите заголовок и текст корпоративного объявления."
      width="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="news-editor-form" variant="primary" loading={saving}>
            {editing ? 'Сохранить изменения' : 'Опубликовать'}
          </Button>
        </>
      }
    >
      <form id="news-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error ? <Alert variant="error" message={error} /> : null}
        <Input
          label="Заголовок"
          placeholder="Введите заголовок новости"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
        <Textarea
          label="Текст новости"
          placeholder="Содержимое публикации…"
          rows={12}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </form>
    </SideDrawer>
  );
};
