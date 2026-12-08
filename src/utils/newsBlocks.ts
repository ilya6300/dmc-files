export type NewsBlockType = 'subheading' | 'text' | 'image';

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
}

export type NewsBlock = NewsSubheadingBlock | NewsTextBlock | NewsImageBlock;

interface SerializedNewsBody {
  __dmc_blocks__: number;
  blocks: Array<{
    id?: unknown;
    type?: unknown;
    content?: unknown;
    src?: unknown;
    caption?: unknown;
  }>;
}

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
  if (type === 'subheading') {
    return { id, type: 'subheading', content: '' };
  }
  if (type === 'image') {
    return { id, type: 'image', src: '', caption: '' };
  }
  return { id, type: 'text', content: '' };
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

export function parseNewsBody(rawBody: string): NewsBlock[] {
  const trimmed = rawBody.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<SerializedNewsBody>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.__dmc_blocks__ === 1 &&
        Array.isArray(parsed.blocks)
      ) {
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
              result.push({
                id,
                type: 'image',
                src: rawSrc,
                caption: typeof entry.caption === 'string' ? entry.caption : '',
              });
            }
          }
        }
        return result;
      }
    } catch {
      // Fall back to plain-text representation for legacy articles.
    }
  }

  return [
    {
      id: createNewsBlockId(),
      type: 'text',
      content: rawBody,
    },
  ];
}

export function serializeNewsBlocks(blocks: NewsBlock[]): string {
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
        cleaned.push({
          id: block.id,
          type: 'image',
          src,
          caption: block.caption.trim(),
        });
      }
    }
  }

  if (cleaned.length === 0) return '';

  return JSON.stringify({
    __dmc_blocks__: 1,
    blocks: cleaned,
  });
}

export function hasValidNewsContent(rawBody: string): boolean {
  const blocks = parseNewsBody(rawBody);
  return blocks.some((block) => {
    if (block.type === 'image') return isSafeImageSrc(block.src);
    return block.content.trim().length > 0;
  });
}

export function extractNewsPlainText(rawBody: string): string {
  const blocks = parseNewsBody(rawBody);
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === 'subheading' || block.type === 'text') {
      const text = block.content.trim();
      if (text) parts.push(text);
    } else if (block.type === 'image') {
      const caption = block.caption.trim();
      if (caption) parts.push(caption);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function countNewsImages(rawBody: string): number {
  return parseNewsBody(rawBody).filter((b) => b.type === 'image').length;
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
