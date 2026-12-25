import React, { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Image as ImageIcon,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Tag,
  X,
} from 'lucide-react';
import {
  Alert,
  Button,
  Divider,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Select,
  Surface,
  useToast,
} from '@dmc-ui';
import { NewsBlocksRenderer } from '../components/news/NewsBlocksRenderer';
import { NewsDictionariesModal } from '../components/news/NewsDictionariesModal';
import {
  NewsMetaBadges,
  getTagButtonClass,
} from '../components/news/NewsMetaBadges';
import { useStores } from '../stores/RootStore';
import type { NewsItem } from '../types/api';
import { formatDateTime } from '../utils/format';
import {
  countNewsImages,
  estimateReadingTime,
  extractNewsPlainText,
  getAuthorInitials,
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
  const [dictionariesOpen, setDictionariesOpen] = useState(false);

  useEffect(() => {
    void Promise.all([newsStore.loadDictionaries(), newsStore.loadNews()]);
  }, [newsStore]);

  const openCreatePage = () => {
    void newsStore.loadDictionaries();
    newsStore.clearSelected();
    setEditingArticle(null);
    setEditorOpen(true);
  };

  const openEditPage = (article: NewsItem) => {
    void newsStore.loadDictionaries();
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
    tag_ids: number[];
    version_id: number | null;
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

  const handleRefresh = () => {
    void Promise.all([newsStore.loadDictionaries(), newsStore.loadNews()]);
  };

  // Dedicated Full-Page Create / Edit View
  if (editorOpen && canPublish) {
    return (
      <NewsEditorView
        article={editingArticle}
        tags={newsStore.tags}
        versions={newsStore.versions}
        loadingDictionaries={newsStore.loadingDictionaries}
        savingDictionary={newsStore.savingDictionary}
        saving={newsStore.saving}
        backLabel={newsStore.selectedArticle ? 'Назад к новости' : 'К списку новостей'}
        onCancel={closeEditor}
        onCreateTag={(name) => newsStore.createTag(name)}
        onCreateVersion={(name) => newsStore.createVersion(name)}
        onSubmit={handleSave}
      />
    );
  }

  // Article Detail View
  if (newsStore.selectedArticle) {
    const article = newsStore.selectedArticle;
    const doc = parseNewsDocument(article.body);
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
            <NewsMetaBadges
              tags={article.tags}
              version={article.version}
              className="mb-3"
            />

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

  const availableVersionsForSelect = newsStore.versions.filter(
    (v) => !newsStore.selectedVersionIds.includes(v.id),
  );
  const selectedVersions = newsStore.versions.filter((v) =>
    newsStore.selectedVersionIds.includes(v.id),
  );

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
              disabled={newsStore.loading || newsStore.loadingDictionaries}
              onClick={handleRefresh}
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  newsStore.loading || newsStore.loadingDictionaries ? 'animate-spin' : ''
                }`}
              />
            </IconButton>
            {canPublish ? (
              <>
                <Button
                  variant="secondary"
                  leftIcon={<Settings2 className="w-4 h-4" />}
                  onClick={() => {
                    void newsStore.loadDictionaries();
                    setDictionariesOpen(true);
                  }}
                >
                  Справочники
                </Button>
                <Button
                  variant="primary"
                  leftIcon={<Plus className="w-4 h-4" />}
                  onClick={openCreatePage}
                >
                  Создать новость
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {newsStore.error ? <Alert variant="error" message={newsStore.error} /> : null}
      {newsStore.dictionaryError ? (
        <Alert variant="warning" message={newsStore.dictionaryError} />
      ) : null}

      <Surface>
        <div className="flex flex-col gap-3 px-5 py-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
                Публикаций: {newsStore.filteredItems.length}
              </span>
              {newsStore.hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => newsStore.clearFilters()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#42a5f5] hover:text-[#2196f3] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3 h-3" />
                  Сбросить фильтры
                </button>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
              <div className="w-full sm:w-48">
                <Select
                  selectSize="sm"
                  aria-label="Фильтр по версии ПО"
                  placeholder={
                    newsStore.selectedVersionIds.length > 0
                      ? 'Добавить версию…'
                      : 'Все версии ПО'
                  }
                  value=""
                  disabled={
                    newsStore.versions.length === 0 ||
                    availableVersionsForSelect.length === 0
                  }
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (Number.isFinite(id) && id > 0) {
                      newsStore.toggleVersionFilter(id);
                    }
                  }}
                  options={availableVersionsForSelect.map((v) => ({
                    value: String(v.id),
                    label: v.name,
                  }))}
                />
              </div>

              <div className="w-full sm:w-72">
                <Input
                  inputSize="sm"
                  placeholder="Поиск по тексту, тегу или версии…"
                  value={newsStore.searchQuery}
                  onChange={(e) => newsStore.setSearchQuery(e.target.value)}
                  leftIcon={<Search className="w-3.5 h-3.5" />}
                />
              </div>
            </div>
          </div>

          {/* Selected version chips */}
          {selectedVersions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[var(--dmc-color-text-secondary)] mr-0.5">
                Версии:
              </span>
              {selectedVersions.map((version) => (
                <button
                  key={version.id}
                  type="button"
                  onClick={() => newsStore.toggleVersionFilter(version.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#2196f3]/45 bg-[#2196f3]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#42a5f5] hover:bg-[#2196f3]/25 transition-colors cursor-pointer"
                >
                  <Tag className="w-3 h-3 opacity-80" />
                  <span>{version.name}</span>
                  <X className="w-3 h-3 ml-0.5 opacity-80" />
                </button>
              ))}
            </div>
          ) : null}

          {/* Tag filter toggle buttons */}
          {newsStore.tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {newsStore.tags.map((tag) => {
                const active = newsStore.selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => newsStore.toggleTagFilter(tag.id)}
                    className={getTagButtonClass(active, 'sm')}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          ) : null}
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
              newsStore.hasActiveFilters
                ? 'Публикации не найдены'
                : 'Новостей пока нет'
            }
            description={
              newsStore.hasActiveFilters
                ? 'Попробуйте изменить фильтры по тегам, версии или поисковый запрос.'
                : canPublish
                  ? 'Опубликуйте первую корпоративную новость для сотрудников.'
                  : 'Здесь будут появляться объявления и новости компании.'
            }
            action={
              newsStore.hasActiveFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => newsStore.clearFilters()}
                >
                  Сбросить фильтры
                </Button>
              ) : canPublish ? (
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
                      <NewsMetaBadges
                        tags={item.tags}
                        version={item.version}
                        size="sm"
                      />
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

      {canPublish ? (
        <NewsDictionariesModal
          open={dictionariesOpen}
          onClose={() => setDictionariesOpen(false)}
        />
      ) : null}
    </div>
  );
});
