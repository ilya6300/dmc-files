import React from 'react';
import { Tag } from 'lucide-react';
import type { NewsTagItem, NewsVersionItem } from '../../types/api';

export const TAG_BUTTON_ACTIVE_CLASS =
  'border-[#2196f3] bg-[#2196f3]/14 text-[#2998ff]';

export const TAG_BUTTON_INACTIVE_CLASS =
  'border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] hover:border-[var(--dmc-color-text-secondary)]/70 hover:bg-[var(--dmc-color-surface-subtle)]';

export function getTagButtonClass(active: boolean, size: 'sm' | 'md' = 'md'): string {
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1 text-[12px] min-h-[28px]'
      : 'px-3.5 py-1.5 text-[13px] min-h-[34px]';
  return `inline-flex items-center justify-center rounded-[6px] border font-semibold tracking-wide transition-colors cursor-pointer select-none ${sizeClass} ${
    active ? TAG_BUTTON_ACTIVE_CLASS : TAG_BUTTON_INACTIVE_CLASS
  }`;
}

export const NewsVersionBadge: React.FC<{
  version: NewsVersionItem;
  size?: 'sm' | 'md';
}> = ({ version, size = 'md' }) => {
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[10px]'
      : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] font-mono font-semibold text-[var(--dmc-color-text-primary)] tracking-tight ${sizeClass}`}
    >
      <Tag className="w-3 h-3 opacity-75" />
      <span>{version.name}</span>
    </span>
  );
};

export const NewsTagBadge: React.FC<{
  tag: NewsTagItem;
  size?: 'sm' | 'md';
}> = ({ tag, size = 'md' }) => {
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[10px]'
      : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center rounded-[6px] border font-semibold tracking-wide ${TAG_BUTTON_ACTIVE_CLASS} ${sizeClass}`}
    >
      {tag.name}
    </span>
  );
};

export const NewsMetaBadges: React.FC<{
  tags: NewsTagItem[];
  version: NewsVersionItem | null;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ tags, version, size = 'md', className = '' }) => {
  if (tags.length === 0 && !version) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {version ? <NewsVersionBadge version={version} size={size} /> : null}
      {tags.map((tag) => (
        <NewsTagBadge key={tag.id} tag={tag} size={size} />
      ))}
    </div>
  );
};
