import React, { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { useParams } from 'react-router-dom';
import { Calendar, Clock, Newspaper } from 'lucide-react';
import { Alert, Divider, EmptyState, Surface } from '@dmc-ui';
import { NewsBlocksRenderer } from '../components/news/NewsBlocksRenderer';
import { useStores } from '../stores/RootStore';
import { formatDateTime } from '../utils/format';
import {
  estimateReadingTime,
  getAuthorInitials,
  getNewsTagMeta,
  parseNewsDocument,
} from '../utils/newsBlocks';

function safeFormattedDate(iso?: string): string | null {
  if (!iso) return null;
  const formatted = formatDateTime(iso);
  return formatted && formatted !== '—' ? formatted : null;
}

export const PublicNewsView: React.FC = observer(() => {
  const { id } = useParams<{ id: string }>();
  const { newsStore } = useStores();

  useEffect(() => {
    if (!id) return;
    void newsStore.loadPublicArticle(id);
  }, [id, newsStore]);

  const article = newsStore.publicArticle;

  useEffect(() => {
    if (!article?.title) return;
    const prevTitle = document.title;
    document.title = article.title;
    return () => {
      document.title = prevTitle;
    };
  }, [article?.title]);

  return (
    <main className="min-h-screen bg-[var(--dmc-color-background)] px-4 py-8 sm:px-6 sm:py-12">
      <div className="max-w-3xl mx-auto">
        {newsStore.publicLoading ? (
          <Surface padding="lg">
            <div className="space-y-4">
              <div className="h-5 w-24 rounded-full bg-[var(--dmc-color-border)]/60 animate-pulse" />
              <div className="h-8 w-3/4 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
              <div className="h-4 w-56 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
              <Divider className="my-6" />
              <div className="space-y-3">
                <div className="h-4 w-full rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
                <div className="h-4 w-11/12 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
                <div className="h-4 w-4/5 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
              </div>
            </div>
          </Surface>
        ) : newsStore.publicError ? (
          <Surface padding="lg">
            <Alert variant="error" message={newsStore.publicError} />
          </Surface>
        ) : !article ? (
          <Surface padding="lg">
            <EmptyState
              icon={<Newspaper className="w-5 h-5" />}
              title="Новость не найдена"
              description="Проверьте правильность ссылки."
            />
          </Surface>
        ) : (
          (() => {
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

            return (
              <Surface padding="lg">
                <article>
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
                </article>
              </Surface>
            );
          })()
        )}
      </div>
    </main>
  );
});
