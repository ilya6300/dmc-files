const STORAGE_KEY = 'dmc_resumable_uploads_v1';
const MAX_ENTRY_AGE_MS = 48 * 60 * 60 * 1000;

export interface SavedUploadSession {
  uploadId: string;
  chunkSize: number;
  totalChunks: number;
  updatedAt: number;
}

type SavedUploadsMap = Record<string, SavedUploadSession>;

function readMap(): SavedUploadsMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};

    const now = Date.now();
    const cleaned: SavedUploadsMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Partial<SavedUploadSession>;
      if (
        typeof entry.uploadId === 'string' &&
        entry.uploadId.length > 0 &&
        typeof entry.chunkSize === 'number' &&
        entry.chunkSize > 0 &&
        typeof entry.totalChunks === 'number' &&
        entry.totalChunks > 0 &&
        typeof entry.updatedAt === 'number' &&
        now - entry.updatedAt < MAX_ENTRY_AGE_MS
      ) {
        cleaned[key] = {
          uploadId: entry.uploadId,
          chunkSize: entry.chunkSize,
          totalChunks: entry.totalChunks,
          updatedAt: entry.updatedAt,
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeMap(map: SavedUploadsMap): void {
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function buildUploadFingerprint(file: File, folderId: string | null): string {
  return `${folderId ?? '__ROOT__'}|${file.name}|${file.size}|${file.lastModified}`;
}

export function getSavedUploadSession(fingerprint: string): SavedUploadSession | null {
  const map = readMap();
  return map[fingerprint] ?? null;
}

export function saveUploadSession(
  fingerprint: string,
  session: Omit<SavedUploadSession, 'updatedAt'>,
): void {
  const map = readMap();
  map[fingerprint] = {
    ...session,
    updatedAt: Date.now(),
  };
  writeMap(map);
}

export function removeUploadSession(fingerprint: string): void {
  const map = readMap();
  if (!(fingerprint in map)) return;
  delete map[fingerprint];
  writeMap(map);
}
