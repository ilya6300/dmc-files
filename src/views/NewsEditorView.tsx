import React, { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Eye,
  Heading2,
  ImageOff,
  ImagePlus,
  Link2,
  Pencil,
  Replace,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  Alert,
  Button,
  Divider,
  IconButton,
  SegmentedTabs,
  Surface,
} from '@dmc-ui';
import { NewsBlocksRenderer } from '../components/news/NewsBlocksRenderer';
import type { NewsItem } from '../types/api';
import { formatDateTime } from '../utils/format';
import {
  createEmptyNewsBlock,
  encodeImageFileForNews,
  isSafeImageSrc,
  parseNewsBody,
  serializeNewsBlocks,
  type NewsBlock,
  type NewsBlockType,
  type NewsImageBlock,
} from '../utils/newsBlocks';

export interface NewsEditorViewProps {
  article: NewsItem | null;
  authorName?: string;
  saving: boolean;
  backLabel?: string;
  onCancel: () => void;
  onSubmit: (payload: { title: string; body: string }) => Promise<string | null>;
}

type EditorTab = 'edit' | 'preview';

const BLOCK_TYPE_LABEL: Record<NewsBlockType, string> = {
  subheading: 'Подзаголовок',
  text: 'Текст',
  image: 'Изображение',
};

export const NewsEditorView: React.FC<NewsEditorViewProps> = ({
  article,
  authorName,
  saving,
  backLabel = 'К списку новостей',
  onCancel,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<NewsBlock[]>([]);
  const [activeTab, setActiveTab] = useState<EditorTab>('edit');
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);

  useEffect(() => {
    setTitle(article?.title ?? '');
    const parsed = article ? parseNewsBody(article.body) : [];
    setBlocks(parsed.length > 0 ? parsed : [createEmptyNewsBlock('text')]);
    setActiveTab('edit');
    setError(null);
    setTitleError(null);
    setFocusBlockId(null);
  }, [article]);

  const addBlock = (type: NewsBlockType) => {
    const nextBlock = createEmptyNewsBlock(type);
    setBlocks((prev) => [...prev, nextBlock]);
    setFocusBlockId(nextBlock.id);
    setActiveTab('edit');
    setError(null);
  };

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

  const removeBlock = (id: string) => {
    setBlocks((prev) => {
      const filtered = prev.filter((b) => b.id !== id);
      return filtered.length > 0 ? filtered : [createEmptyNewsBlock('text')];
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setTitleError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Укажите обязательный заголовок новости.');
      setError('Заполните обязательный заголовок перед публикацией.');
      setActiveTab('edit');
      return;
    }

    const serializedBody = serializeNewsBlocks(blocks);
    if (!serializedBody) {
      setError('Добавьте хотя бы один заполненный блок: подзаголовок, текст или изображение.');
      setActiveTab('edit');
      return;
    }

    const err = await onSubmit({ title: trimmedTitle, body: serializedBody });
    if (err) {
      setError(err);
    }
  };

  const isEditing = Boolean(article);
  const displayAuthor = article?.author_name ?? authorName;
  const displayDate = formatDateTime(
    article?.updated_at ?? article?.created_at ?? new Date().toISOString(),
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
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
          <h1 className="hidden sm:block font-display text-lg font-semibold text-[var(--dmc-color-text-primary)] truncate">
            {isEditing ? 'Редактирование новости' : 'Новая публикация'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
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
                key: 'preview',
                label: 'Предпросмотр',
                icon: <Eye className="w-3.5 h-3.5" />,
              },
            ]}
          />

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

      {error ? (
        <Alert
          variant="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}

      <Surface padding="lg">
        {activeTab === 'preview' ? (
          <article className="max-w-3xl mx-auto">
            <div className="flex items-center gap-2 text-xs text-[var(--dmc-color-text-secondary)] tabular-nums">
              {displayAuthor ? (
                <>
                  <span>{displayAuthor}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{displayDate}</span>
            </div>

            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[var(--dmc-color-title)] leading-tight text-balance">
              {title.trim() || 'Заголовок не указан'}
            </h1>

            <Divider className="my-6" />

            <NewsBlocksRenderer
              blocks={blocks}
              emptyFallback={
                <p className="text-[14px] text-[var(--dmc-color-text-secondary)] py-6">
                  Добавьте блоки подзаголовка, текста или изображения в режиме редактора, чтобы увидеть публикацию.
                </p>
              }
            />
          </article>
        ) : (
          <form
            id="news-page-editor-form"
            onSubmit={(e) => void handleSubmit(e)}
            className="max-w-3xl mx-auto flex flex-col gap-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="news-editor-title"
                  className="text-[12px] font-medium text-[var(--dmc-color-text-secondary)]"
                >
                  Заголовок <span className="text-[#df2727]">*</span>
                </label>
                {displayAuthor ? (
                  <span className="text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums">
                    {displayAuthor} · {displayDate}
                  </span>
                ) : null}
              </div>

              <input
                id="news-editor-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (titleError) setTitleError(null);
                  if (error) setError(null);
                }}
                placeholder="Введите заголовок новости…"
                autoFocus={!isEditing}
                className={`w-full bg-transparent border-b pb-2 font-display text-2xl sm:text-3xl font-bold text-[var(--dmc-color-title)] placeholder:text-[var(--dmc-color-input-text-muted)]/60 leading-tight focus:outline-none transition-colors ${
                  titleError
                    ? 'border-[#df2727]'
                    : 'border-[var(--dmc-color-border)] focus:border-[#2196f3]'
                }`}
              />
              {titleError ? (
                <p className="mt-1.5 text-[12px] text-[#df2727]">{titleError}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-5">
              {blocks.map((block, index) => (
                <EditorBlockRow
                  key={block.id}
                  block={block}
                  index={index}
                  total={blocks.length}
                  autoFocus={focusBlockId === block.id}
                  onFocused={() => {
                    if (focusBlockId === block.id) setFocusBlockId(null);
                  }}
                  onMoveUp={() => moveBlock(index, -1)}
                  onMoveDown={() => moveBlock(index, 1)}
                  onRemove={() => removeBlock(block.id)}
                  onChange={(updater) => updateBlock(block.id, updater)}
                />
              ))}
            </div>

            <Divider />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-medium text-[var(--dmc-color-text-secondary)] mr-1">
                  Добавить блок:
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Heading2 className="w-4 h-4" />}
                  onClick={() => addBlock('subheading')}
                  disabled={saving}
                >
                  Подзаголовок
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<AlignLeft className="w-4 h-4" />}
                  onClick={() => addBlock('text')}
                  disabled={saving}
                >
                  Текст
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ImagePlus className="w-4 h-4" />}
                  onClick={() => addBlock('image')}
                  disabled={saving}
                >
                  Изображение
                </Button>
              </div>

              <span className="font-mono text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap">
                Блоков: {blocks.length}
              </span>
            </div>
          </form>
        )}
      </Surface>
    </div>
  );
};

interface EditorBlockRowProps {
  block: NewsBlock;
  index: number;
  total: number;
  autoFocus: boolean;
  onFocused: () => void;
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
    } else if (block.type === 'text' && textareaRef.current) {
      textareaRef.current.focus();
      onFocused();
    }
  }, [autoFocus, block.type, onFocused]);

  useEffect(() => {
    if (block.type !== 'text' || !textareaRef.current) return;
    const el = textareaRef.current;
    el.style.height = 'auto';
    el.style.height = `${Math.max(88, el.scrollHeight)}px`;
  }, [block]);

  return (
    <div className="group pt-4 first:pt-0 border-t first:border-t-0 border-[var(--dmc-color-border)]/70">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-medium text-[var(--dmc-color-text-secondary)] tabular-nums">
          {index + 1}. {BLOCK_TYPE_LABEL[block.type]}
        </span>

        <div className="flex items-center gap-0.5">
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
          placeholder="Введите подзаголовок раздела…"
          className="w-full bg-transparent border-b border-transparent hover:border-[var(--dmc-color-border)] focus:border-[#2196f3] pb-1 font-display text-lg sm:text-xl font-semibold text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/55 leading-snug focus:outline-none transition-colors"
        />
      ) : null}

      {block.type === 'text' ? (
        <textarea
          ref={textareaRef}
          rows={3}
          value={block.content}
          onChange={(e) => {
            const val = e.target.value;
            onChange((prev) =>
              prev.type === 'text' ? { ...prev, content: val } : prev,
            );
          }}
          placeholder="Введите текст абзаца…"
          className="w-full resize-none bg-transparent border-b border-transparent hover:border-[var(--dmc-color-border)] focus:border-[#2196f3] pb-1 text-[15px] text-[var(--dmc-color-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)]/55 leading-[1.7] focus:outline-none transition-colors"
        />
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
    return (
      <figure className="my-1">
        <div className="relative overflow-hidden rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]">
          {previewFailed ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center text-[var(--dmc-color-text-secondary)]">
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
              className="block w-full max-h-[560px] object-contain mx-auto"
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
              className="bg-[var(--dmc-color-surface)]/95 backdrop-blur-xs"
            >
              Заменить
            </Button>
          </div>
        </div>

        <input
          type="text"
          value={block.caption}
          onChange={(e) => onChange({ ...block, caption: e.target.value })}
          placeholder="Подпись к изображению (необязательно)…"
          className="mt-2 w-full bg-transparent text-center text-[12px] text-[var(--dmc-color-text-secondary)] placeholder:text-[var(--dmc-color-input-text-muted)]/55 border-b border-transparent focus:border-[#2196f3] pb-0.5 focus:outline-none transition-colors"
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
            Перетащите изображение сюда или выберите файл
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
