import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Calendar,
  CheckCircle2,
  Clock,
  Code,
  Columns2,
  Eye,
  GripVertical,
  Heading2,
  ImageOff,
  ImagePlus,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pencil,
  Plus,
  Quote,
  Replace,
  Tag,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  Alert,
  Button,
  Divider,
  IconButton,
  Input,
  SegmentedTabs,
  Select,
  Surface,
} from '@dmc-ui';
import { NewsBlocksRenderer } from '../components/news/NewsBlocksRenderer';
import { NewsMetaBadges, getTagButtonClass } from '../components/news/NewsMetaBadges';
import type { NewsItem, NewsTagItem, NewsVersionItem } from '../types/api';
import { formatDateTime } from '../utils/format';
import {
  createEmptyNewsBlock,
  encodeImageFileForNews,
  estimateReadingTime,
  getAuthorInitials,
  isSafeImageSrc,
  parseNewsDocument,
  serializeNewsBlocks,
  type NewsBlock,
  type NewsBlockType,
  type NewsCalloutBlock,
  type NewsCalloutTone,
  type NewsImageBlock,
  type NewsImageWidth,
  type NewsListBlock,
  type NewsQuoteBlock,
} from '../utils/newsBlocks';

export interface NewsEditorViewProps {
  article: NewsItem | null;
  tags: NewsTagItem[];
  versions: NewsVersionItem[];
  loadingDictionaries?: boolean;
  savingDictionary?: boolean;
  authorName?: string;
  saving: boolean;
  backLabel?: string;
  onCancel: () => void;
  onCreateTag: (
    name: string,
  ) => Promise<{ item: NewsTagItem | null; error: string | null }>;
  onCreateVersion: (
    name: string,
  ) => Promise<{ item: NewsVersionItem | null; error: string | null }>;
  onSubmit: (payload: {
    title: string;
    body: string;
    tag_ids: number[];
    version_id: number;
  }) => Promise<string | null>;
}

type EditorTab = 'edit' | 'preview' | 'split';

const BLOCK_TYPE_META: Record<
  NewsBlockType,
  { label: string; icon: React.ReactNode }
> = {
  subheading: { label: 'Подзаголовок', icon: <Heading2 className="w-3.5 h-3.5" /> },
  text: { label: 'Текст', icon: <AlignLeft className="w-3.5 h-3.5" /> },
  list: { label: 'Список', icon: <List className="w-3.5 h-3.5" /> },
  image: { label: 'Изображение', icon: <ImagePlus className="w-3.5 h-3.5" /> },
  callout: { label: 'Врезка', icon: <Info className="w-3.5 h-3.5" /> },
  quote: { label: 'Цитата', icon: <Quote className="w-3.5 h-3.5" /> },
  divider: { label: 'Разделитель', icon: <Minus className="w-3.5 h-3.5" /> },
};

const BLOCK_TYPE_ORDER: NewsBlockType[] = [
  'subheading',
  'text',
  'list',
  'image',
  'callout',
  'quote',
  'divider',
];

const IMAGE_SHADOW_CLASS =
  'shadow-[0_18px_40px_-14px_rgba(0,0,0,0.48),0_6px_16px_-6px_rgba(0,0,0,0.28)]';

function safeDate(iso?: string): string | null {
  if (!iso) return null;
  const formatted = formatDateTime(iso);
  return formatted && formatted !== '—' ? formatted : null;
}

export const NewsEditorView: React.FC<NewsEditorViewProps> = ({
  article,
  tags,
  versions,
  loadingDictionaries = false,
  savingDictionary = false,
  authorName,
  saving,
  backLabel = 'К списку новостей',
  onCancel,
  onCreateTag,
  onCreateVersion,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [addingTag, setAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);
  const [addingVersion, setAddingVersion] = useState(false);
  const [newVersionName, setNewVersionName] = useState('');
  const [versionError, setVersionError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<NewsBlock[]>([]);
  const [activeTab, setActiveTab] = useState<EditorTab>('edit');
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);
  const [openInserterIndex, setOpenInserterIndex] = useState<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  useEffect(() => {
    setTitle(article?.title ?? '');
    setSelectedTagIds(article?.tags?.map((t) => t.id) ?? []);
    setSelectedVersionId(article?.version ? String(article.version.id) : '');
    setAddingTag(false);
    setNewTagName('');
    setTagError(null);
    setAddingVersion(false);
    setNewVersionName('');
    setVersionError(null);
    const doc = article ? parseNewsDocument(article.body) : { blocks: [] };
    setBlocks(doc.blocks.length > 0 ? doc.blocks : [createEmptyNewsBlock('text')]);
    setActiveTab('edit');
    setError(null);
    setTitleError(null);
    setFocusBlockId(null);
    setOpenInserterIndex(null);
  }, [article]);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
    if (tagError) setTagError(null);
    if (error) setError(null);
  };

  const handleAddTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setTagError('Введите название тега.');
      return;
    }
    setTagError(null);
    const res = await onCreateTag(trimmed);
    if (res.error) {
      setTagError(res.error);
      return;
    }
    if (res.item) {
      const createdId = res.item.id;
      setSelectedTagIds((prev) => (prev.includes(createdId) ? prev : [...prev, createdId]));
    }
    setNewTagName('');
    setAddingTag(false);
  };

  const handleAddVersion = async () => {
    const trimmed = newVersionName.trim();
    if (!trimmed) {
      setVersionError('Введите название версии.');
      return;
    }
    setVersionError(null);
    const res = await onCreateVersion(trimmed);
    if (res.error) {
      setVersionError(res.error);
      return;
    }
    if (res.item) {
      setSelectedVersionId(String(res.item.id));
    }
    setNewVersionName('');
    setAddingVersion(false);
  };

  const insertBlockAt = useCallback((index: number, type: NewsBlockType) => {
    const nextBlock = createEmptyNewsBlock(type);
    setBlocks((prev) => {
      const next = [...prev];
      next.splice(index, 0, nextBlock);
      return next;
    });
    if (type !== 'divider' && type !== 'image') {
      setFocusBlockId(nextBlock.id);
    }
    setOpenInserterIndex(null);
    setError(null);
  }, []);

  const addBlock = useCallback(
    (type: NewsBlockType) => {
      insertBlockAt(blocks.length, type);
      if (activeTab === 'preview') setActiveTab('edit');
    },
    [activeTab, blocks.length, insertBlockAt],
  );

  const updateBlock = (id: string, updater: (block: NewsBlock) => NewsBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? updater(b) : b)));
    if (error) setError(null);
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    setBlocks((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const reorderBlock = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    setBlocks((prev) => {
      if (from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => {
      const filtered = prev.filter((b) => b.id !== id);
      return filtered.length > 0 ? filtered : [createEmptyNewsBlock('text')];
    });
  };

  // Support Ctrl+V image paste anywhere in editor
  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageItem = Array.from(items).find((item) =>
      item.type.startsWith('image/'),
    );
    if (!imageItem) return;

    const file = imageItem.getAsFile();
    if (!file) return;

    e.preventDefault();
    try {
      const encoded = await encodeImageFileForNews(file);
      const imgBlock: NewsImageBlock = {
        id: createEmptyNewsBlock('image').id,
        type: 'image',
        src: encoded,
        caption: '',
        width: 'normal',
      };
      setBlocks((prev) => [...prev, imgBlock]);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось вставить изображение.',
      );
    }
  }, []);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setTitleError(null);
    setTagError(null);
    setVersionError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Укажите обязательный заголовок новости.');
      setError('Заполните обязательный заголовок перед публикацией.');
      if (activeTab === 'preview') setActiveTab('edit');
      return;
    }

    if (selectedTagIds.length === 0) {
      setTagError('Выберите хотя бы один тег (или добавьте новый).');
      setError('Выберите хотя бы один тег перед публикацией.');
      if (activeTab === 'preview') setActiveTab('edit');
      return;
    }

    const parsedVersionId = Number(selectedVersionId);
    if (!selectedVersionId || !Number.isFinite(parsedVersionId)) {
      setVersionError('Выберите версию ПО (или добавьте новую).');
      setError('Выберите версию ПО перед публикацией.');
      if (activeTab === 'preview') setActiveTab('edit');
      return;
    }

    const serializedBody = serializeNewsBlocks(blocks);
    if (!serializedBody) {
      setError(
        'Добавьте хотя бы один заполненный блок: заголовок, текст, список, изображение, врезку или цитату.',
      );
      if (activeTab === 'preview') setActiveTab('edit');
      return;
    }

    const err = await onSubmit({
      title: trimmedTitle,
      body: serializedBody,
      tag_ids: selectedTagIds,
      version_id: parsedVersionId,
    });
    if (err) {
      setError(err);
    }
  };

  const isEditing = Boolean(article);
  const displayAuthor = article?.author_name ?? authorName;
  const authorInitials = getAuthorInitials(displayAuthor);
  const displayDate = safeDate(
    article?.updated_at ?? article?.created_at ?? new Date().toISOString(),
  );
  const readingTime = estimateReadingTime(blocks);
  const selectedTags = tags.filter((t) => selectedTagIds.includes(t.id));
  const selectedVersion =
    versions.find((v) => String(v.id) === selectedVersionId) ?? null;

  const previewNode = (
    <article className="max-w-3xl mx-auto">
      <NewsMetaBadges
        tags={selectedTags}
        version={selectedVersion}
        className="mb-3"
      />

      <h1 className="font-display text-2xl sm:text-[32px] font-bold text-[var(--dmc-color-text-primary)] leading-[1.2] text-balance">
        {title.trim() || 'Заголовок не указан'}
      </h1>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
        {displayAuthor ? (
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2196f3]/20 text-[10px] font-bold text-[#42a5f5]">
              {authorInitials}
            </span>
            <span className="font-medium text-[var(--dmc-color-text-primary)]">
              {displayAuthor}
            </span>
          </div>
        ) : null}

        {displayDate ? (
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 opacity-75" />
            <span>{displayDate}</span>
          </span>
        ) : null}

        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 opacity-75" />
          <span>~{readingTime} мин чтения</span>
        </span>
      </div>

      <Divider className="my-6" />

      <NewsBlocksRenderer
        blocks={blocks}
        emptyFallback={
          <p className="text-[14px] text-[var(--dmc-color-text-secondary)] py-6">
            Добавьте блоки в режиме редактора, чтобы увидеть публикацию.
          </p>
        }
      />
    </article>
  );

  const editorFormNode = (
    <form
      id="news-page-editor-form"
      onSubmit={(e) => void handleSubmit(e)}
      onPaste={(e) => void handlePaste(e)}
      className="max-w-3xl mx-auto flex flex-col gap-3"
    >
      {/* Tags & Version metadata */}
      <div className="flex flex-col gap-4 rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]/40 p-4 mb-2">
        {/* Multi-select Tag buttons */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--dmc-color-input-text-muted)]">
              <Tag className="w-3.5 h-3.5" />
              Теги <span className="text-[#df2727]">*</span>
            </span>
            {!addingTag ? (
              <button
                type="button"
                onClick={() => {
                  setAddingTag(true);
                  setTagError(null);
                }}
                disabled={savingDictionary}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#42a5f5] hover:text-[#2196f3] transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Добавить тег
              </button>
            ) : null}
          </div>

          {loadingDictionaries && tags.length === 0 ? (
            <span className="text-[12px] text-[var(--dmc-color-text-secondary)]">
              Загрузка тегов…
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.length === 0 && !addingTag ? (
                <span className="text-[12px] text-[var(--dmc-color-text-secondary)]">
                  Тегов пока нет — добавьте первый тег справа.
                </span>
              ) : null}
              {tags.map((item) => {
                const active = selectedTagIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(item.id)}
                    className={getTagButtonClass(active, 'md')}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          )}

          {addingTag ? (
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <div className="w-full sm:w-56">
                <Input
                  inputSize="sm"
                  placeholder="Название нового тега"
                  value={newTagName}
                  maxLength={255}
                  autoFocus
                  onChange={(e) => {
                    setNewTagName(e.target.value);
                    if (tagError) setTagError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddTag();
                    } else if (e.key === 'Escape') {
                      setAddingTag(false);
                      setNewTagName('');
                    }
                  }}
                />
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={savingDictionary}
                onClick={() => void handleAddTag()}
              >
                Создать
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={savingDictionary}
                onClick={() => {
                  setAddingTag(false);
                  setNewTagName('');
                  setTagError(null);
                }}
              >
                Отмена
              </Button>
            </div>
          ) : null}

          {tagError ? (
            <p className="text-[12px] text-[#df2727]">{tagError}</p>
          ) : null}
        </div>

        <Divider />

        {/* Version Select + inline add */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="w-full sm:w-64">
              <Select
                label="Версия ПО *"
                selectSize="sm"
                placeholder={
                  loadingDictionaries && versions.length === 0
                    ? 'Загрузка версий…'
                    : versions.length === 0
                      ? 'Нет доступных версий'
                      : 'Выберите версию…'
                }
                value={selectedVersionId}
                onChange={(e) => {
                  setSelectedVersionId(e.target.value);
                  if (versionError) setVersionError(null);
                  if (error) setError(null);
                }}
                options={versions.map((v) => ({
                  value: String(v.id),
                  label: v.name,
                }))}
                error={versionError ?? undefined}
              />
            </div>

            {!addingVersion ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Plus className="w-3.5 h-3.5" />}
                disabled={savingDictionary}
                onClick={() => {
                  setAddingVersion(true);
                  setVersionError(null);
                }}
              >
                Добавить версию
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-40">
                  <Input
                    inputSize="sm"
                    placeholder="Например, 1.4.2"
                    value={newVersionName}
                    maxLength={255}
                    autoFocus
                    onChange={(e) => {
                      setNewVersionName(e.target.value);
                      if (versionError) setVersionError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddVersion();
                      } else if (e.key === 'Escape') {
                        setAddingVersion(false);
                        setNewVersionName('');
                      }
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={savingDictionary}
                  onClick={() => void handleAddVersion()}
                >
                  Создать
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={savingDictionary}
                  onClick={() => {
                    setAddingVersion(false);
                    setNewVersionName('');
                    setVersionError(null);
                  }}
                >
                  Отмена
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Title */}
      <div className="mb-3">
        <input
          id="news-editor-title"
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (titleError) setTitleError(null);
            if (error) setError(null);
          }}
          placeholder="Заголовок публикации…"
          autoFocus={!isEditing}
          className={`w-full bg-transparent pb-2 font-display text-2xl sm:text-[32px] font-bold text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 leading-[1.2] focus:outline-none border-b transition-colors ${
            titleError
              ? 'border-[#df2727]'
              : 'border-transparent hover:border-[var(--dmc-color-border)] focus:border-[#2196f3]'
          }`}
        />
        {titleError ? (
          <p className="mt-1.5 text-[12px] text-[#df2727]">{titleError}</p>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
            {displayAuthor ? (
              <div className="inline-flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#2196f3]/20 text-[9px] font-bold text-[#42a5f5]">
                  {authorInitials}
                </span>
                <span>{displayAuthor}</span>
              </div>
            ) : null}
            {displayDate ? (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3 h-3 opacity-75" />
                {displayDate}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3 h-3 opacity-75" />~{readingTime} мин чтения
            </span>
          </div>
        )}
      </div>

      {/* Blocks */}
      <div className="flex flex-col">
        {blocks.map((block, index) => (
          <React.Fragment key={block.id}>
            <InlineBlockInserter
              open={openInserterIndex === index}
              onToggle={() =>
                setOpenInserterIndex((prev) => (prev === index ? null : index))
              }
              onSelect={(type) => insertBlockAt(index, type)}
            />

            <div
              onDragOver={(e) => {
                if (dragIndex === null || dragIndex === index) return;
                e.preventDefault();
                setDragOverIndex(index);
              }}
              onDragLeave={() => {
                if (dragOverIndex === index) setDragOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  reorderBlock(dragIndex, index);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              className={`rounded-[10px] transition-all ${
                dragOverIndex === index
                  ? 'ring-2 ring-[#2196f3]/60 bg-[#2196f3]/5'
                  : ''
              } ${dragIndex === index ? 'opacity-45' : ''}`}
            >
              <EditorBlockRow
                block={block}
                index={index}
                total={blocks.length}
                autoFocus={focusBlockId === block.id}
                onFocused={() => {
                  if (focusBlockId === block.id) setFocusBlockId(null);
                }}
                onDragStart={() => setDragIndex(index)}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onMoveUp={() => moveBlock(index, -1)}
                onMoveDown={() => moveBlock(index, 1)}
                onRemove={() => removeBlock(block.id)}
                onChange={(updater) => updateBlock(block.id, updater)}
              />
            </div>
          </React.Fragment>
        ))}
      </div>

      <Divider className="my-3" />

      {/* Bottom Add Block Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--dmc-color-text-secondary)] mr-1">
            Добавить:
          </span>
          {BLOCK_TYPE_ORDER.map((type) => (
            <Button
              key={type}
              variant="outline"
              size="sm"
              leftIcon={BLOCK_TYPE_META[type].icon}
              onClick={() => addBlock(type)}
              disabled={saving}
            >
              {BLOCK_TYPE_META[type].label}
            </Button>
          ))}
        </div>

        <span className="font-mono text-[11px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
          Блоков: {blocks.length}
        </span>
      </div>

      <p className="text-[11px] text-[var(--dmc-color-text-secondary)]/75 mt-1">
        Совет: можно вставлять скриншоты через <kbd className="font-mono px-1 py-0.5 rounded bg-[var(--dmc-color-surface-subtle)]">Ctrl+V</kbd>, а в тексте использовать{' '}
        <code className="font-mono">**жирный**</code>, <code className="font-mono">*курсив*</code>, <code className="font-mono">`код`</code> и <code className="font-mono">[ссылка](https://…)</code>.
      </p>
    </form>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Sticky Top Toolbar */}
      <div className="sticky top-0 z-20 -mx-2 px-2 py-2.5 backdrop-blur-md bg-[var(--dmc-color-bg)]/85 border-b border-[var(--dmc-color-border)]/50">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={onCancel}
              disabled={saving}
            >
              {backLabel}
            </Button>
            <span
              aria-hidden="true"
              className="hidden sm:inline text-[var(--dmc-color-border)]"
            >
              |
            </span>
            <h1 className="hidden sm:block font-display text-base font-semibold text-[var(--dmc-color-text-primary)] truncate">
              {isEditing ? 'Редактирование новости' : 'Новая публикация'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
            <div className="hidden xl:block">
              <SegmentedTabs
                value={activeTab}
                onChange={(key) => setActiveTab(key as EditorTab)}
                options={[
                  {
                    key: 'edit',
                    label: 'Редактор',
                    icon: <Pencil className="w-3.5 h-3.5" />,
                  },
                  {
                    key: 'split',
                    label: 'Сплит',
                    icon: <Columns2 className="w-3.5 h-3.5" />,
                  },
                  {
                    key: 'preview',
                    label: 'Предпросмотр',
                    icon: <Eye className="w-3.5 h-3.5" />,
                  },
                ]}
              />
            </div>

            <div className="xl:hidden">
              <SegmentedTabs
                value={activeTab === 'split' ? 'edit' : activeTab}
                onChange={(key) => setActiveTab(key as EditorTab)}
                options={[
                  {
                    key: 'edit',
                    label: 'Редактор',
                    icon: <Pencil className="w-3.5 h-3.5" />,
                  },
                  {
                    key: 'preview',
                    label: 'Предпросмотр',
                    icon: <Eye className="w-3.5 h-3.5" />,
                  },
                ]}
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button variant="secondary" onClick={onCancel} disabled={saving}>
                Отмена
              </Button>
              <Button
                type="submit"
                form="news-page-editor-form"
                variant="primary"
                loading={saving}
              >
                {isEditing ? 'Сохранить изменения' : 'Опубликовать'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {error ? (
        <Alert
          variant="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}

      {activeTab === 'split' ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          <Surface padding="lg">{editorFormNode}</Surface>
          <Surface padding="lg" className="xl:sticky xl:top-20">
            <div className="mb-4 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--dmc-color-text-secondary)]">
              <Eye className="w-3.5 h-3.5" />
              Живой предпросмотр
            </div>
            {previewNode}
          </Surface>
        </div>
      ) : (
        <Surface padding="lg">
          {activeTab === 'preview' ? previewNode : editorFormNode}
        </Surface>
      )}
    </div>
  );
};

const InlineBlockInserter: React.FC<{
  open: boolean;
  onToggle: () => void;
  onSelect: (type: NewsBlockType) => void;
}> = ({ open, onToggle, onSelect }) => {
  return (
    <div className="relative flex items-center h-5 group/insert">
      <div
        className={`w-full h-px transition-colors ${
          open
            ? 'bg-[#2196f3]/50'
            : 'bg-transparent group-hover/insert:bg-[var(--dmc-color-border)]/70'
        }`}
      />
      <button
        type="button"
        onClick={onToggle}
        title="Вставить блок"
        className={`absolute left-1/2 -translate-x-1/2 inline-flex h-5 w-5 items-center justify-center rounded-full border text-[var(--dmc-color-text-secondary)] transition-all cursor-pointer ${
          open
            ? 'opacity-100 border-[#2196f3] bg-[#2196f3] text-white'
            : 'opacity-0 group-hover/insert:opacity-100 border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] hover:border-[#2196f3] hover:text-[#42a5f5]'
        }`}
      >
        {open ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
      </button>

      {open ? (
        <div className="absolute left-1/2 top-5 -translate-x-1/2 z-30 flex flex-wrap items-center gap-1 rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
          {BLOCK_TYPE_ORDER.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onSelect(type)}
              className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--dmc-color-text-primary)] hover:bg-[#2196f3]/15 hover:text-[#42a5f5] transition-colors whitespace-nowrap cursor-pointer"
            >
              {BLOCK_TYPE_META[type].icon}
              <span>{BLOCK_TYPE_META[type].label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

interface EditorBlockRowProps {
  block: NewsBlock;
  index: number;
  total: number;
  autoFocus: boolean;
  onFocused: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onChange: (updater: (block: NewsBlock) => NewsBlock) => void;
}

const EditorBlockRow: React.FC<EditorBlockRowProps> = ({
  block,
  index,
  total,
  autoFocus,
  onFocused,
  onDragStart,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  onRemove,
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    if (block.type === 'subheading' && inputRef.current) {
      inputRef.current.focus();
      onFocused();
    } else if (
      (block.type === 'text' || block.type === 'callout' || block.type === 'quote') &&
      textareaRef.current
    ) {
      textareaRef.current.focus();
      onFocused();
    }
  }, [autoFocus, block.type, onFocused]);

  useEffect(() => {
    if (
      (block.type !== 'text' && block.type !== 'callout' && block.type !== 'quote') ||
      !textareaRef.current
    ) {
      return;
    }
    const el = textareaRef.current;
    el.style.height = 'auto';
    el.style.height = `${Math.max(block.type === 'text' ? 72 : 56, el.scrollHeight)}px`;
  }, [block]);

  const applyWrapFormat = (prefix: string, suffix: string, fallbackText: string) => {
    if (block.type !== 'text' || !textareaRef.current) return;
    const el = textareaRef.current;
    const start = el.selectionStart ?? block.content.length;
    const end = el.selectionEnd ?? block.content.length;
    const selected = block.content.slice(start, end) || fallbackText;
    const nextContent =
      block.content.slice(0, start) + prefix + selected + suffix + block.content.slice(end);
    onChange((prev) =>
      prev.type === 'text' ? { ...prev, content: nextContent } : prev,
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length,
      );
    });
  };

  return (
    <div className="group/block rounded-[10px] px-2 py-2 -mx-2 hover:bg-[var(--dmc-color-surface-subtle)]/40 focus-within:bg-[var(--dmc-color-surface-subtle)]/55 transition-colors">
      {/* Subtle controls revealed on hover or focus */}
      <div className="flex items-center justify-between gap-2 mb-1 opacity-0 group-hover/block:opacity-100 group-focus-within/block:opacity-100 transition-opacity duration-150">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--dmc-color-text-secondary)]">
          <span
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              onDragStart();
            }}
            onDragEnd={onDragEnd}
            title="Перетащить блок"
            className="cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-[var(--dmc-color-border)]/50 text-[var(--dmc-color-text-secondary)]"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </span>
          {BLOCK_TYPE_META[block.type].icon}
          <span>{BLOCK_TYPE_META[block.type].label}</span>
        </div>

        <div className="flex items-center gap-0.5">
          {block.type === 'text' ? (
            <div className="flex items-center gap-0.5 mr-2 pr-2 border-r border-[var(--dmc-color-border)]">
              <button
                type="button"
                title="Жирный (**текст**)"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyWrapFormat('**', '**', 'текст')}
                className="p-1 rounded hover:bg-[var(--dmc-color-border)]/60 text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] cursor-pointer"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Курсив (*текст*)"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyWrapFormat('*', '*', 'текст')}
                className="p-1 rounded hover:bg-[var(--dmc-color-border)]/60 text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] cursor-pointer"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Код (`код`)"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyWrapFormat('`', '`', 'код')}
                className="p-1 rounded hover:bg-[var(--dmc-color-border)]/60 text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] cursor-pointer"
              >
                <Code className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Ссылка ([название](https://...))"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyWrapFormat('[', '](https://example.com)', 'ссылка')}
                className="p-1 rounded hover:bg-[var(--dmc-color-border)]/60 text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          <IconButton
            label="Переместить выше"
            size="sm"
            disabled={index === 0}
            onClick={onMoveUp}
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton
            label="Переместить ниже"
            size="sm"
            disabled={index === total - 1}
            onClick={onMoveDown}
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton
            label="Удалить блок"
            variant="danger"
            size="sm"
            onClick={onRemove}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </div>

      {block.type === 'subheading' ? (
        <input
          ref={inputRef}
          type="text"
          value={block.content}
          onChange={(e) => {
            const val = e.target.value;
            onChange((prev) =>
              prev.type === 'subheading' ? { ...prev, content: val } : prev,
            );
          }}
          placeholder="Подзаголовок раздела…"
          className="w-full bg-transparent pl-3 border-l-[3px] border-[#2196f3] font-display text-lg sm:text-[21px] font-semibold text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 leading-snug focus:outline-none"
        />
      ) : null}

      {block.type === 'text' ? (
        <textarea
          ref={textareaRef}
          rows={2}
          value={block.content}
          onChange={(e) => {
            const val = e.target.value;
            onChange((prev) =>
              prev.type === 'text' ? { ...prev, content: val } : prev,
            );
          }}
          placeholder="Напишите текст абзаца…"
          className="w-full resize-none bg-transparent text-[15px] text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 leading-[1.75] focus:outline-none"
        />
      ) : null}

      {block.type === 'list' ? (
        <ListBlockEditor
          block={block}
          onChange={(next) => onChange(() => next)}
        />
      ) : null}

      {block.type === 'callout' ? (
        <CalloutBlockEditor
          block={block}
          textareaRef={textareaRef}
          onChange={(next) => onChange(() => next)}
        />
      ) : null}

      {block.type === 'quote' ? (
        <QuoteBlockEditor
          block={block}
          textareaRef={textareaRef}
          onChange={(next) => onChange(() => next)}
        />
      ) : null}

      {block.type === 'divider' ? (
        <div className="my-2 flex items-center justify-center gap-2 py-1">
          <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/55" />
          <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/55" />
          <span className="h-1 w-1 rounded-full bg-[var(--dmc-color-text-secondary)]/55" />
        </div>
      ) : null}

      {block.type === 'image' ? (
        <ImageBlockEditor
          block={block}
          onChange={(next) => onChange(() => next)}
        />
      ) : null}
    </div>
  );
};

const ListBlockEditor: React.FC<{
  block: NewsListBlock;
  onChange: (next: NewsListBlock) => void;
}> = ({ block, onChange }) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const updateItem = (idx: number, val: string) => {
    const next = [...block.items];
    next[idx] = val;
    onChange({ ...block, items: next });
  };

  const addItemAfter = (idx: number) => {
    const next = [...block.items];
    next.splice(idx + 1, 0, '');
    onChange({ ...block, items: next });
    requestAnimationFrame(() => inputRefs.current[idx + 1]?.focus());
  };

  const removeItem = (idx: number) => {
    if (block.items.length <= 1) return;
    const next = block.items.filter((_, i) => i !== idx);
    onChange({ ...block, items: next });
    requestAnimationFrame(() => inputRefs.current[Math.max(0, idx - 1)]?.focus());
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ ...block, style: 'bullet' })}
          className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            block.style === 'bullet'
              ? 'bg-[#2196f3]/15 text-[#42a5f5]'
              : 'text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
          }`}
        >
          <List className="w-3.5 h-3.5" />
          Маркированный
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...block, style: 'ordered' })}
          className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            block.style === 'ordered'
              ? 'bg-[#2196f3]/15 text-[#42a5f5]'
              : 'text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5" />
          Нумерованный
        </button>
      </div>

      <div className="space-y-1.5 pl-2">
        {block.items.map((item, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <span className="w-5 text-right text-[13px] font-semibold text-[#42a5f5] shrink-0 select-none">
              {block.style === 'ordered' ? `${idx + 1}.` : '•'}
            </span>
            <input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              value={item}
              onChange={(e) => updateItem(idx, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addItemAfter(idx);
                } else if (e.key === 'Backspace' && !item && block.items.length > 1) {
                  e.preventDefault();
                  removeItem(idx);
                }
              }}
              placeholder="Пункт списка… (Enter — новый пункт)"
              className="flex-1 bg-transparent text-[15px] text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 focus:outline-none"
            />
            {block.items.length > 1 ? (
              <button
                type="button"
                onClick={() => removeItem(idx)}
                className="p-1 text-[var(--dmc-color-text-secondary)]/60 hover:text-[#df2727] cursor-pointer"
                aria-label="Удалить пункт"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
};

const CALLOUT_TONES: Array<{
  tone: NewsCalloutTone;
  label: string;
  wrapper: string;
  icon: React.ReactNode;
}> = [
  {
    tone: 'info',
    label: 'Инфо',
    wrapper: 'border-l-[#2196f3] bg-[#2196f3]/10',
    icon: <Info className="w-4 h-4 text-[#42a5f5] shrink-0 mt-0.5" />,
  },
  {
    tone: 'warning',
    label: 'Важно',
    wrapper: 'border-l-[#f0b323] bg-[#f0b323]/12',
    icon: <AlertTriangle className="w-4 h-4 text-[#f6c445] shrink-0 mt-0.5" />,
  },
  {
    tone: 'success',
    label: 'Успех',
    wrapper: 'border-l-[#3cab42] bg-[#3cab42]/12',
    icon: <CheckCircle2 className="w-4 h-4 text-[#5fd166] shrink-0 mt-0.5" />,
  },
];

const CalloutBlockEditor: React.FC<{
  block: NewsCalloutBlock;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (next: NewsCalloutBlock) => void;
}> = ({ block, textareaRef, onChange }) => {
  const current =
    CALLOUT_TONES.find((t) => t.tone === block.tone) ?? CALLOUT_TONES[0];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        {CALLOUT_TONES.map((t) => (
          <button
            key={t.tone}
            type="button"
            onClick={() => onChange({ ...block, tone: t.tone })}
            className={`rounded-[6px] px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              block.tone === t.tone
                ? 'bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] ring-1 ring-[var(--dmc-color-border)]'
                : 'text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        className={`flex items-start gap-3 rounded-r-[10px] border-l-[3px] px-4 py-3 ${current.wrapper}`}
      >
        {current.icon}
        <textarea
          ref={textareaRef}
          rows={2}
          value={block.content}
          onChange={(e) => onChange({ ...block, content: e.target.value })}
          placeholder="Текст выделенной врезки…"
          className="w-full resize-none bg-transparent text-[14px] text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/55 leading-[1.65] focus:outline-none"
        />
      </div>
    </div>
  );
};

const QuoteBlockEditor: React.FC<{
  block: NewsQuoteBlock;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (next: NewsQuoteBlock) => void;
}> = ({ block, textareaRef, onChange }) => {
  return (
    <div className="border-l-[3px] border-[var(--dmc-color-border)] pl-5 py-1 space-y-2">
      <textarea
        ref={textareaRef}
        rows={2}
        value={block.content}
        onChange={(e) => onChange({ ...block, content: e.target.value })}
        placeholder="Текст цитаты…"
        className="w-full resize-none bg-transparent text-[16px] italic text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 leading-[1.7] focus:outline-none"
      />
      <input
        type="text"
        value={block.author}
        onChange={(e) => onChange({ ...block, author: e.target.value })}
        placeholder="Автор цитаты (необязательно)…"
        className="w-full bg-transparent text-[12px] text-[var(--dmc-color-text-secondary)] placeholder:text-[var(--dmc-color-input-text-muted)]/50 focus:outline-none"
      />
    </div>
  );
};

const WIDTH_OPTIONS: Array<{ value: NewsImageWidth; label: string }> = [
  { value: 'compact', label: 'Компактно' },
  { value: 'normal', label: 'Обычный' },
  { value: 'full', label: 'Широкий' },
];

const ImageBlockEditor: React.FC<{
  block: NewsImageBlock;
  onChange: (next: NewsImageBlock) => void;
}> = ({ block, onChange }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [loadingImage, setLoadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setImageError(null);
    setLoadingImage(true);
    try {
      const encoded = await encodeImageFileForNews(file);
      setPreviewFailed(false);
      onChange({ ...block, src: encoded });
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'Не удалось загрузить изображение.',
      );
    } finally {
      setLoadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleApplyUrl = () => {
    setImageError(null);
    const trimmed = urlInput.trim();
    if (!isSafeImageSrc(trimmed)) {
      setImageError('Укажите корректную ссылку, начинающуюся с https:// или http://.');
      return;
    }
    setPreviewFailed(false);
    onChange({ ...block, src: trimmed });
    setUrlInput('');
  };

  if (block.src && isSafeImageSrc(block.src)) {
    const width = block.width ?? 'normal';
    const maxWidthClass =
      width === 'compact'
        ? 'max-w-[340px]'
        : width === 'full'
          ? 'w-full'
          : 'max-w-full';

    return (
      <figure className="my-2">
        <div
          className={`relative mx-auto ${width === 'full' ? 'w-full' : 'w-fit'} ${maxWidthClass}`}
        >
          {previewFailed ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-6 text-center rounded-[12px] bg-[var(--dmc-color-surface-subtle)] text-[var(--dmc-color-text-secondary)]">
              <ImageOff className="w-6 h-6 opacity-70" />
              <p className="text-[13px] font-medium text-[var(--dmc-color-text-primary)]">
                Не удалось загрузить изображение по этому адресу
              </p>
            </div>
          ) : (
            <img
              src={block.src}
              alt={block.caption || 'Иллюстрация к новости'}
              referrerPolicy="no-referrer"
              onError={() => setPreviewFailed(true)}
              className={`block ${width === 'full' ? 'w-full' : 'max-w-full w-auto'} max-h-[560px] h-auto rounded-[12px] object-contain ${IMAGE_SHADOW_CLASS}`}
            />
          )}

          <div className="absolute top-3 right-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Replace className="w-3.5 h-3.5" />}
              onClick={() => {
                setPreviewFailed(false);
                onChange({ ...block, src: '' });
              }}
              className="bg-[var(--dmc-color-surface)]/95 backdrop-blur-xs shadow-md"
            >
              Заменить
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          {WIDTH_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ ...block, width: opt.value })}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                width === opt.value
                  ? 'bg-[#2196f3]/15 text-[#42a5f5]'
                  : 'text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={block.caption}
          onChange={(e) => onChange({ ...block, caption: e.target.value })}
          placeholder="Подпись к изображению (необязательно)…"
          className="mt-1.5 w-full bg-transparent text-center text-[12px] text-[var(--dmc-color-text-secondary)] placeholder:text-[var(--dmc-color-input-text-muted)]/55 border-b border-transparent focus:border-[#2196f3] pb-0.5 focus:outline-none transition-colors"
        />
      </figure>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void handleFile(e.dataTransfer.files?.[0]);
      }}
      className={`rounded-[10px] border border-dashed p-5 transition-colors duration-150 ${
        dragOver
          ? 'border-[#2196f3] bg-[var(--dmc-color-focus-bg)]'
          : 'border-[var(--dmc-color-chip-idle-border)] bg-[var(--dmc-color-surface-subtle)]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      <div className="flex flex-col items-center text-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[#2196f3]">
          <UploadCloud className="w-5 h-5" />
        </div>

        <div>
          <p className="text-[13px] font-medium text-[var(--dmc-color-text-primary)]">
            Перетащите изображение, выберите файл или вставьте через Ctrl+V
          </p>
          <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
            PNG, JPG, WebP или GIF
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          loading={loadingImage}
          onClick={() => fileInputRef.current?.click()}
        >
          Выбрать изображение
        </Button>

        <div className="w-full max-w-md pt-2 flex items-center gap-2">
          <div className="relative flex-1">
            <Link2 className="w-3.5 h-3.5 text-[var(--dmc-color-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (imageError) setImageError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyUrl();
                }
              }}
              placeholder="Или вставьте ссылку https://…"
              className="w-full h-[34px] rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] pl-8 pr-3 text-[12px] text-[var(--dmc-color-input-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)] focus:outline-none focus:border-[#2196f3]"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleApplyUrl}
            disabled={!urlInput.trim()}
          >
            Вставить
          </Button>
        </div>

        {imageError ? (
          <p className="text-[12px] text-[#df2727]">{imageError}</p>
        ) : null}
      </div>
    </div>
  );
};
