import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImageOff,
  Info,
  Maximize2,
  X,
} from 'lucide-react';
import {
  isSafeImageSrc,
  isSafeLinkHref,
  type NewsBlock,
  type NewsCalloutTone,
  type NewsImageWidth,
} from '../../utils/newsBlocks';

const INLINE_TOKEN_REGEX =
  /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;

export function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(INLINE_TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--dmc-color-text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-[5px] bg-[var(--dmc-color-surface-subtle)] px-1.5 py-0.5 font-mono text-[0.9em] text-[#42a5f5]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('[') && part.endsWith(')')) {
      const sep = part.indexOf('](');
      if (sep > 1) {
        const label = part.slice(1, sep);
        const href = part.slice(sep + 2, -1);
        if (isSafeLinkHref(href)) {
          return (
            <a
              key={idx}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#42a5f5] underline decoration-[#42a5f5]/40 underline-offset-2 hover:decoration-[#42a5f5] transition-colors"
            >
              {label}
            </a>
          );
        }
      }
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const IMAGE_SHADOW_CLASS =
  'shadow-[0_18px_40px_-14px_rgba(0,0,0,0.48),0_6px_16px_-6px_rgba(0,0,0,0.28)]';

const IMAGE_WIDTH_CLASS: Record<NewsImageWidth, string> = {
  compact: 'max-w-[340px]',
  normal: 'max-w-full',
  full: 'w-full',
};

const SafeNewsImage: React.FC<{
  src: string;
  alt: string;
  width?: NewsImageWidth;
  onZoom?: (src: string, alt: string) => void;
}> = ({ src, alt, width = 'normal', onZoom }) => {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageSrc(src) || failed) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 px-6 text-center rounded-[12px] bg-[var(--dmc-color-surface-subtle)] text-[var(--dmc-color-text-secondary)]">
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

  const maxHeightClass = width === 'full' ? 'max-h-[680px]' : 'max-h-[560px]';

  return (
    <div
      className={`group relative mx-auto ${width === 'full' ? 'w-full' : 'w-fit'} ${IMAGE_WIDTH_CLASS[width]}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onClick={() => onZoom?.(src, alt)}
        className={`block ${width === 'full' ? 'w-full' : 'max-w-full w-auto'} ${maxHeightClass} h-auto rounded-[12px] object-contain ${IMAGE_SHADOW_CLASS} transition-transform duration-200 ${
          onZoom ? 'cursor-zoom-in group-hover:scale-[1.005]' : ''
        }`}
      />
      {onZoom ? (
        <button
          type="button"
          onClick={() => onZoom(src, alt)}
          aria-label="Увеличить изображение"
          className="absolute bottom-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-xs transition-opacity duration-150 group-hover:opacity-100 hover:bg-black/75 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      ) : null}
    </div>
  );
};

const ImageLightbox: React.FC<{
  src: string;
  alt: string;
  onClose: () => void;
}> = ({ src, alt, onClose }) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр изображения"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-8 backdrop-blur-xs"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть просмотр"
        className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] max-w-[92vw] rounded-[12px] object-contain shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
      />
    </div>
  );
};

const CALLOUT_STYLES: Record<
  NewsCalloutTone,
  { wrapper: string; icon: React.ReactNode }
> = {
  info: {
    wrapper: 'border-l-[#2196f3] bg-[#2196f3]/10',
    icon: <Info className="w-4 h-4 text-[#42a5f5] shrink-0 mt-0.5" />,
  },
  warning: {
    wrapper: 'border-l-[#f0b323] bg-[#f0b323]/12',
    icon: <AlertTriangle className="w-4 h-4 text-[#f6c445] shrink-0 mt-0.5" />,
  },
  success: {
    wrapper: 'border-l-[#3cab42] bg-[#3cab42]/12',
    icon: <CheckCircle2 className="w-4 h-4 text-[#5fd166] shrink-0 mt-0.5" />,
  },
};

export interface NewsBlocksRendererProps {
  blocks: NewsBlock[];
  emptyFallback?: React.ReactNode;
}

export const NewsBlocksRenderer: React.FC<NewsBlocksRendererProps> = ({
  blocks,
  emptyFallback = null,
}) => {
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(
    null,
  );

  const visibleBlocks = blocks.filter((block) => {
    if (block.type === 'image') return isSafeImageSrc(block.src);
    if (block.type === 'list') return block.items.some((i) => i.trim().length > 0);
    if (block.type === 'divider') return true;
    return block.content.trim().length > 0;
  });

  if (visibleBlocks.length === 0) {
    return <>{emptyFallback}</>;
  }

  const firstTextIndex = visibleBlocks.findIndex((b) => b.type === 'text');
  const hasMultipleBlocks = visibleBlocks.length > 1;

  return (
    <>
      <div className="flex flex-col gap-5">
        {visibleBlocks.map((block, index) => {
          if (block.type === 'subheading') {
            return (
              <h2
                key={block.id}
                className="font-display text-lg sm:text-[21px] font-semibold text-[var(--dmc-color-text-primary)] leading-snug pt-3 first:pt-0 pl-3 border-l-[3px] border-[#2196f3]"
              >
                {block.content}
              </h2>
            );
          }

          if (block.type === 'image') {
            return (
              <figure key={block.id} className="my-2">
                <SafeNewsImage
                  src={block.src}
                  alt={block.caption || 'Иллюстрация к новости'}
                  width={block.width}
                  onZoom={(src, alt) => setLightbox({ src, alt })}
                />
                {block.caption.trim() ? (
                  <figcaption className="mt-3 text-center text-[12px] text-[var(--dmc-color-text-secondary)]">
                    {block.caption}
                  </figcaption>
                ) : null}
              </figure>
            );
          }

          if (block.type === 'list') {
            const items = block.items.map((i) => i.trim()).filter(Boolean);
            if (block.style === 'ordered') {
              return (
                <ol
                  key={block.id}
                  className="list-decimal pl-6 space-y-2 text-[15px] text-[var(--dmc-color-text-primary)] leading-[1.65] marker:text-[#42a5f5] marker:font-semibold"
                >
                  {items.map((item, idx) => (
                    <li key={idx} className="pl-1">
                      {renderInlineFormatting(item)}
                    </li>
                  ))}
                </ol>
              );
            }
            return (
              <ul
                key={block.id}
                className="list-disc pl-6 space-y-2 text-[15px] text-[var(--dmc-color-text-primary)] leading-[1.65] marker:text-[#42a5f5]"
              >
                {items.map((item, idx) => (
                  <li key={idx} className="pl-1">
                    {renderInlineFormatting(item)}
                  </li>
                ))}
              </ul>
            );
          }

          if (block.type === 'callout') {
            const style = CALLOUT_STYLES[block.tone] ?? CALLOUT_STYLES.info;
            return (
              <div
                key={block.id}
                className={`flex items-start gap-3 rounded-r-[10px] border-l-[3px] px-4 py-3.5 text-[14px] text-[var(--dmc-color-text-primary)] leading-[1.65] ${style.wrapper}`}
              >
                {style.icon}
                <div className="min-w-0 flex-1 whitespace-pre-wrap">
                  {renderInlineFormatting(block.content)}
                </div>
              </div>
            );
          }

          if (block.type === 'quote') {
            return (
              <blockquote
                key={block.id}
                className="my-1 border-l-[3px] border-[var(--dmc-color-border)] pl-5 py-1"
              >
                <p className="text-[16px] italic text-[var(--dmc-color-text-primary)]/90 leading-[1.7] whitespace-pre-wrap">
                  {renderInlineFormatting(block.content)}
                </p>
                {block.author.trim() ? (
                  <footer className="mt-2 text-[12px] font-medium text-[var(--dmc-color-text-secondary)]">
                    — {block.author.trim()}
                  </footer>
                ) : null}
              </blockquote>
            );
          }

          if (block.type === 'divider') {
            return (
              <div
                key={block.id}
                role="separator"
                className="my-2 flex items-center justify-center gap-2"
              >
                <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/45" />
                <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/45" />
                <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/45" />
              </div>
            );
          }

          const isLead = hasMultipleBlocks && index === firstTextIndex;
          return (
            <p
              key={block.id}
              className={`whitespace-pre-wrap leading-[1.75] ${
                isLead
                  ? 'text-[16px] text-[var(--dmc-color-text-primary)]/95'
                  : 'text-[15px] text-[var(--dmc-color-text-primary)]/88'
              }`}
            >
              {renderInlineFormatting(block.content)}
            </p>
          );
        })}
      </div>

      {lightbox ? (
        <ImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          onClose={() => setLightbox(null)}
        />
      ) : null}
    </>
  );
};
