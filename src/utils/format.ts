export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) {
    return '—';
  }
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ', 'ТБ'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIdx]}`;
}

export function formatEta(seconds?: number): string {
  if (
    seconds === undefined ||
    seconds === null ||
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return '—';
  }
  const rounded = Math.ceil(seconds);
  if (rounded < 60) {
    return `~${rounded} с`;
  }
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return minutes > 0 ? `~${hours} ч ${minutes} мин` : `~${hours} ч`;
  }
  return secs > 0 ? `~${minutes} мин ${secs} с` : `~${minutes} мин`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const MIME_FORMAT_MAP: Record<string, string> = {
  'application/vnd.android.package-archive': 'APK',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/pdf': 'PDF',
  'application/zip': 'ZIP',
  'application/x-rar-compressed': 'RAR',
  'application/x-7z-compressed': '7Z',
  'text/plain': 'TXT',
  'text/csv': 'CSV',
  'application/json': 'JSON',
  'application/octet-stream': 'BIN',
};

export function getFileFormatLabel(name: string, mimeType?: string | null): string {
  const trimmed = name.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    const ext = trimmed.slice(lastDot + 1).trim();
    if (/^[a-zA-Z0-9]{1,10}$/.test(ext)) {
      return ext.toUpperCase();
    }
  }
  if (mimeType) {
    const mapped = MIME_FORMAT_MAP[mimeType.toLowerCase()];
    if (mapped) return mapped;
    const sub = mimeType.split('/')[1]?.split(';')[0]?.trim();
    if (sub && sub.length <= 12) return sub.toUpperCase();
  }
  return 'Файл';
}

export type PreviewFileKind = 'txt' | 'doc' | 'docx' | 'pdf';

export function getPreviewKind(
  name: string,
  mimeType?: string | null,
): PreviewFileKind | null {
  const trimmed = name.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    const ext = trimmed.slice(lastDot + 1);
    if (ext === 'txt') return 'txt';
    if (ext === 'doc') return 'doc';
    if (ext === 'docx') return 'docx';
    if (ext === 'pdf') return 'pdf';
  }

  const normalizedMime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  switch (normalizedMime) {
    case 'text/plain':
      return 'txt';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'application/pdf':
      return 'pdf';
    default:
      return null;
  }
}

