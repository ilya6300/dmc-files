import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { isSafeImageSrc, type NewsBlock } from '../../utils/newsBlocks';

const SafeNewsImage: React.FC<{
  src: string;
  alt: string;
}> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageSrc(src) || failed) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center text-[var(--dmc-color-text-secondary)]">
        <ImageOff className="w-6 h-6 opacity-70" />
        <p className="text-[13px] font-medium text-[var(--dmc-color-text-primary)]">
          Не удалось отобразить изображение
        </p>
        <p className="text-[12px] text-[var(--dmc-color-text-secondary)]">
          Проверьте ссылку или загрузите файл повторно
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="block w-full max-h-[560px] object-contain mx-auto"
    />
  );
};

export interface NewsBlocksRendererProps {
  blocks: NewsBlock[];
  emptyFallback?: React.ReactNode;
}

export const NewsBlocksRenderer: React.FC<NewsBlocksRendererProps> = ({
  blocks,
  emptyFallback = null,
}) => {
  const visibleBlocks = blocks.filter((block) => {
    if (block.type === 'image') return isSafeImageSrc(block.src);
    return block.content.trim().length > 0;
  });

  if (visibleBlocks.length === 0) {
    return <>{emptyFallback}</>;
  }

  return (
    <div className="flex flex-col gap-5">
      {visibleBlocks.map((block) => {
        if (block.type === 'subheading') {
          return (
            <h2
              key={block.id}
              className="font-display text-lg sm:text-xl font-semibold text-[var(--dmc-color-text-primary)] leading-snug pt-2 first:pt-0"
            >
              {block.content}
            </h2>
          );
        }

        if (block.type === 'image') {
          return (
            <figure key={block.id} className="my-1">
              <div className="overflow-hidden rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]">
                <SafeNewsImage
                  src={block.src}
                  alt={block.caption || 'Иллюстрация к новости'}
                />
              </div>
              {block.caption.trim() ? (
                <figcaption className="mt-2 text-center text-[12px] text-[var(--dmc-color-text-secondary)]">
                  {block.caption}
                </figcaption>
              ) : null}
            </figure>
          );
        }

        return (
          <p
            key={block.id}
            className="text-[15px] text-[var(--dmc-color-text-primary)] leading-[1.7] whitespace-pre-wrap"
          >
            {block.content}
          </p>
        );
      })}
    </div>
  );
};
