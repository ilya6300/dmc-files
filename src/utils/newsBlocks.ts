export type NewsBlockType =
  | 'subheading'
  | 'text'
  | 'image'
  | 'list'
  | 'callout'
  | 'quote'
  | 'divider';

export type NewsTag = '' | 'announcement' | 'release' | 'important' | 'guide';

export type NewsImageWidth = 'compact' | 'normal' | 'full';
export type NewsListStyle = 'bullet' | 'ordered';
export type NewsCalloutTone = 'info' | 'warning' | 'success';

export interface NewsSubheadingBlock {
  id: string;
  type: 'subheading';
  content: string;
}

export interface NewsTextBlock {
  id: string;
  type: 'text';
  content: string;
}

export interface NewsImageBlock {
  id: string;
  type: 'image';
  src: string;
  caption: string;
  width?: NewsImageWidth;
}

export interface NewsListBlock {
  id: string;
  type: 'list';
  style: NewsListStyle;
  items: string[];
}

export interface NewsCalloutBlock {
  id: string;
  type: 'callout';
  tone: NewsCalloutTone;
  content: string;
}

export interface NewsQuoteBlock {
  id: string;
  type: 'quote';
  content: string;
  author: string;
}

export interface NewsDividerBlock {
  id: string;
  type: 'divider';
}

export type NewsBlock =
  | NewsSubheadingBlock
  | NewsTextBlock
  | NewsImageBlock
  | NewsListBlock
  | NewsCalloutBlock
  | NewsQuoteBlock
  | NewsDividerBlock;

export interface NewsDocument {
  tag: NewsTag;
  blocks: NewsBlock[];
}

interface SerializedNewsBody {
  __dmc_blocks__: number;
  tag?: unknown;
  blocks: Array<{
    id?: unknown;
    type?: unknown;
    content?: unknown;
    src?: unknown;
    caption?: unknown;
    width?: unknown;
    style?: unknown;
    items?: unknown;
    tone?: unknown;
    author?: unknown;
  }>;
}

export const NEWS_TAG_OPTIONS: Array<{
  value: NewsTag;
  label: string;
  badgeClass: string;
}> = [
  {
    value: '',
    label: 'Без тега',
    badgeClass: '',
  },
  {
    value: 'announcement',
    label: 'Объявление',
    badgeClass: 'bg-[#2196f3]/15 text-[#42a5f5] border-[#2196f3]/30',
  },
  {
    value: 'release',
    label: 'Релиз',
    badgeClass: 'bg-[#3cab42]/15 text-[#5fd166] border-[#3cab42]/30',
  },
  {
    value: 'important',
    label: 'Важно',
    badgeClass: 'bg-[#f0b323]/15 text-[#f6c445] border-[#f0b323]/35',
  },
  {
    value: 'guide',
    label: 'Инструкция',
    badgeClass: 'bg-[#9c6ade]/15 text-[#b78ef0] border-[#9c6ade]/30',
  },
];

export function getNewsTagMeta(tag?: NewsTag) {
  if (!tag) return null;
  return NEWS_TAG_OPTIONS.find((opt) => opt.value === tag) ?? null;
}

const VALID_TAGS = new Set<NewsTag>([
  '',
  'announcement',
  'release',
  'important',
  'guide',
]);
const VALID_IMAGE_WIDTHS = new Set<NewsImageWidth>(['compact', 'normal', 'full']);
const VALID_LIST_STYLES = new Set<NewsListStyle>(['bullet', 'ordered']);
const VALID_CALLOUT_TONES = new Set<NewsCalloutTone>([
  'info',
  'warning',
  'success',
]);

const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function createNewsBlockId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `blk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyNewsBlock(type: NewsBlockType): NewsBlock {
  const id = createNewsBlockId();
  switch (type) {
    case 'subheading':
      return { id, type: 'subheading', content: '' };
    case 'image':
      return { id, type: 'image', src: '', caption: '', width: 'normal' };
    case 'list':
      return { id, type: 'list', style: 'bullet', items: [''] };
    case 'callout':
      return { id, type: 'callout', tone: 'info', content: '' };
    case 'quote':
      return { id, type: 'quote', content: '', author: '' };
    case 'divider':
      return { id, type: 'divider' };
    default:
      return { id, type: 'text', content: '' };
  }
}

export function isSafeImageSrc(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeLinkHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseNewsDocument(rawBody: string): NewsDocument {
  const trimmed = rawBody.trim();
  if (!trimmed) return { tag: '', blocks: [] };

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<SerializedNewsBody>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.__dmc_blocks__ === 1 &&
        Array.isArray(parsed.blocks)
      ) {
        const tag: NewsTag =
          typeof parsed.tag === 'string' && VALID_TAGS.has(parsed.tag as NewsTag)
            ? (parsed.tag as NewsTag)
            : '';

        const result: NewsBlock[] = [];
        for (const entry of parsed.blocks) {
          if (!entry || typeof entry !== 'object') continue;
          const id =
            typeof entry.id === 'string' && entry.id.trim()
              ? entry.id
              : createNewsBlockId();

          if (entry.type === 'subheading') {
            result.push({
              id,
              type: 'subheading',
              content: typeof entry.content === 'string' ? entry.content : '',
            });
          } else if (entry.type === 'text') {
            result.push({
              id,
              type: 'text',
              content: typeof entry.content === 'string' ? entry.content : '',
            });
          } else if (entry.type === 'image') {
            const rawSrc = typeof entry.src === 'string' ? entry.src.trim() : '';
            if (isSafeImageSrc(rawSrc)) {
              const width: NewsImageWidth =
                typeof entry.width === 'string' &&
                VALID_IMAGE_WIDTHS.has(entry.width as NewsImageWidth)
                  ? (entry.width as NewsImageWidth)
                  : 'normal';
              result.push({
                id,
                type: 'image',
                src: rawSrc,
                caption: typeof entry.caption === 'string' ? entry.caption : '',
                width,
              });
            }
          } else if (entry.type === 'list') {
            const style: NewsListStyle =
              typeof entry.style === 'string' &&
              VALID_LIST_STYLES.has(entry.style as NewsListStyle)
                ? (entry.style as NewsListStyle)
                : 'bullet';
            const items = Array.isArray(entry.items)
              ? entry.items.filter((i): i is string => typeof i === 'string')
              : [];
            result.push({
              id,
              type: 'list',
              style,
              items: items.length > 0 ? items : [''],
            });
          } else if (entry.type === 'callout') {
            const tone: NewsCalloutTone =
              typeof entry.tone === 'string' &&
              VALID_CALLOUT_TONES.has(entry.tone as NewsCalloutTone)
                ? (entry.tone as NewsCalloutTone)
                : 'info';
            result.push({
              id,
              type: 'callout',
              tone,
              content: typeof entry.content === 'string' ? entry.content : '',
            });
          } else if (entry.type === 'quote') {
            result.push({
              id,
              type: 'quote',
              content: typeof entry.content === 'string' ? entry.content : '',
              author: typeof entry.author === 'string' ? entry.author : '',
            });
          } else if (entry.type === 'divider') {
            result.push({ id, type: 'divider' });
          }
        }
        return { tag, blocks: result };
      }
    } catch {
      // Fall back to plain-text representation for legacy articles.
    }
  }

  return {
    tag: '',
    blocks: [
      {
        id: createNewsBlockId(),
        type: 'text',
        content: rawBody,
      },
    ],
  };
}

export function parseNewsBody(rawBody: string): NewsBlock[] {
  return parseNewsDocument(rawBody).blocks;
}

export function serializeNewsBlocks(blocks: NewsBlock[], tag: NewsTag = ''): string {
  const cleaned: NewsBlock[] = [];

  for (const block of blocks) {
    if (block.type === 'subheading') {
      const content = block.content.trim();
      if (content) {
        cleaned.push({ id: block.id, type: 'subheading', content });
      }
    } else if (block.type === 'text') {
      if (block.content.trim()) {
        cleaned.push({
          id: block.id,
          type: 'text',
          content: block.content.replace(/\s+$/, ''),
        });
      }
    } else if (block.type === 'image') {
      const src = block.src.trim();
      if (isSafeImageSrc(src)) {
        const entry: NewsImageBlock = {
          id: block.id,
          type: 'image',
          src,
          caption: block.caption.trim(),
        };
        if (block.width && block.width !== 'normal') {
          entry.width = block.width;
        }
        cleaned.push(entry);
      }
    } else if (block.type === 'list') {
      const items = block.items.map((i) => i.trim()).filter(Boolean);
      if (items.length > 0) {
        cleaned.push({
          id: block.id,
          type: 'list',
          style: block.style,
          items,
        });
      }
    } else if (block.type === 'callout') {
      const content = block.content.trim();
      if (content) {
        cleaned.push({
          id: block.id,
          type: 'callout',
          tone: block.tone,
          content,
        });
      }
    } else if (block.type === 'quote') {
      const content = block.content.trim();
      if (content) {
        cleaned.push({
          id: block.id,
          type: 'quote',
          content,
          author: block.author.trim(),
        });
      }
    } else if (block.type === 'divider') {
      cleaned.push({ id: block.id, type: 'divider' });
    }
  }

  const hasContent = cleaned.some((b) => b.type !== 'divider');
  if (!hasContent) return '';

  const payload: {
    __dmc_blocks__: number;
    tag?: NewsTag;
    blocks: NewsBlock[];
  } = {
    __dmc_blocks__: 1,
    blocks: cleaned,
  };
  if (tag) {
    payload.tag = tag;
  }

  return JSON.stringify(payload);
}

export function hasValidNewsContent(rawBody: string): boolean {
  const blocks = parseNewsBody(rawBody);
  return blocks.some((block) => {
    if (block.type === 'image') return isSafeImageSrc(block.src);
    if (block.type === 'list') return block.items.some((i) => i.trim().length > 0);
    if (block.type === 'divider') return false;
    return block.content.trim().length > 0;
  });
}

export function extractNewsPlainText(rawBody: string): string {
  const blocks = parseNewsBody(rawBody);
  const parts: string[] = [];
  for (const block of blocks) {
    if (
      block.type === 'subheading' ||
      block.type === 'text' ||
      block.type === 'callout' ||
      block.type === 'quote'
    ) {
      const text = block.content.trim();
      if (text) parts.push(text);
    } else if (block.type === 'list') {
      for (const item of block.items) {
        const trimmed = item.trim();
        if (trimmed) parts.push(trimmed);
      }
    } else if (block.type === 'image') {
      const caption = block.caption.trim();
      if (caption) parts.push(caption);
    }
  }
  return parts
    .join(' ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countNewsImages(rawBody: string): number {
  return parseNewsBody(rawBody).filter((b) => b.type === 'image').length;
}

export function estimateReadingTime(blocks: NewsBlock[]): number {
  let words = 0;
  for (const block of blocks) {
    let text = '';
    if (
      block.type === 'subheading' ||
      block.type === 'text' ||
      block.type === 'callout' ||
      block.type === 'quote'
    ) {
      text = block.content;
    } else if (block.type === 'list') {
      text = block.items.join(' ');
    }
    if (text.trim()) {
      words += text.trim().split(/\s+/).length;
    }
  }
  return Math.max(1, Math.round(words / 180));
}

export function getAuthorInitials(name?: string): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Не удалось прочитать файл изображения.'));
      }
    };
    reader.onerror = () => reject(new Error('Ошибка чтения файла изображения.'));
    reader.readAsDataURL(file);
  });
}

export async function encodeImageFileForNews(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Поддерживаются только изображения PNG, JPG, WebP и GIF.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Размер изображения не должен превышать 15 МБ.');
  }

  if (file.type === 'image/gif') {
    if (file.size > 3 * 1024 * 1024) {
      throw new Error('Размер GIF не должен превышать 3 МБ.');
    }
    return readFileAsDataUrl(file);
  }

  if (file.type === 'image/png' && file.size <= 350 * 1024) {
    return readFileAsDataUrl(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Не удалось декодировать изображение.'));
      image.src = objectUrl;
    });

    const maxDim = 1400;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return readFileAsDataUrl(file);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const webpUrl = canvas.toDataURL('image/webp', 0.84);
    if (webpUrl.startsWith('data:image/webp;base64,')) {
      return webpUrl;
    }
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
