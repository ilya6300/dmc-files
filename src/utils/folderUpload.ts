export interface UploadTreeFile {
  file: File;
  relativeFolderPath: string;
}

export interface UploadTreePayload {
  folderPaths: string[];
  files: UploadTreeFile[];
  skippedSystemCount: number;
}

const SYSTEM_JUNK_FILES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  '.localized',
]);

const SYSTEM_JUNK_DIRS = new Set([
  '__macosx',
  '.spotlight-v100',
  '.trashes',
  '.fseventsd',
]);

function isSystemJunkFile(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return true;
  if (SYSTEM_JUNK_FILES.has(lower)) return true;
  if (lower.startsWith('._')) return true;
  return false;
}

function isSystemJunkDir(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return true;
  return SYSTEM_JUNK_DIRS.has(lower);
}

function sortFolderPathsTopDown(paths: Iterable<string>): string[] {
  return Array.from(paths).sort((a, b) => {
    const depthA = a.split('/').length;
    const depthB = b.split('/').length;
    if (depthA !== depthB) return depthA - depthB;
    return a.localeCompare(b, 'ru');
  });
}

function readDirectoryBatch(
  reader: FileSystemDirectoryReader,
): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    reader.readEntries(resolve, reject);
  });
}

async function readAllDirectoryEntries(
  dirEntry: FileSystemDirectoryEntry,
): Promise<FileSystemEntry[]> {
  const reader = dirEntry.createReader();
  const collected: FileSystemEntry[] = [];

  while (true) {
    const batch = await readDirectoryBatch(reader);
    if (batch.length === 0) break;
    collected.push(...batch);
  }

  return collected;
}

function readFileEntry(fileEntry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    fileEntry.file(resolve, reject);
  });
}

function isDirectoryEntry(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
}

function isFileEntry(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

export function buildUploadTreeFromFileList(
  fileList: FileList | File[],
  options: { filterSystemJunk?: boolean } = {},
): UploadTreePayload {
  const folderSet = new Set<string>();
  const files: UploadTreeFile[] = [];
  let skippedSystemCount = 0;

  const list = Array.from(fileList);
  for (const file of list) {
    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
    const hasRelativeFolders = relPath.includes('/');
    const shouldFilter = options.filterSystemJunk ?? hasRelativeFolders;

    if (hasRelativeFolders) {
      const segments = relPath.split('/').filter(Boolean);
      const folderSegments = segments.slice(0, -1);

      if (shouldFilter && folderSegments.some(isSystemJunkDir)) {
        skippedSystemCount += 1;
        continue;
      }

      // Register all ancestor folder paths even if the file itself is skipped as system junk,
      // so empty directories inside a selected folder tree are preserved.
      let acc = '';
      for (const seg of folderSegments) {
        acc = acc ? `${acc}/${seg}` : seg;
        folderSet.add(acc);
      }

      if (shouldFilter && isSystemJunkFile(file.name)) {
        skippedSystemCount += 1;
        continue;
      }

      files.push({
        file,
        relativeFolderPath: folderSegments.join('/'),
      });
    } else {
      if (shouldFilter && isSystemJunkFile(file.name)) {
        skippedSystemCount += 1;
        continue;
      }
      files.push({
        file,
        relativeFolderPath: '',
      });
    }
  }

  return {
    folderPaths: sortFolderPathsTopDown(folderSet),
    files,
    skippedSystemCount,
  };
}

export interface DragDropSnapshot {
  entries: FileSystemEntry[];
  fallbackFiles: File[];
}

export function captureDragDropSnapshot(dataTransfer: DataTransfer): DragDropSnapshot {
  const entries: FileSystemEntry[] = [];
  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i += 1) {
      const item = dataTransfer.items[i];
      if (item.kind !== 'file') continue;
      const entry =
        typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
      if (entry) {
        entries.push(entry);
      }
    }
  }

  const fallbackFiles = dataTransfer.files ? Array.from(dataTransfer.files) : [];
  return { entries, fallbackFiles };
}

export async function buildUploadTreeFromDropSnapshot(
  snapshot: DragDropSnapshot,
): Promise<UploadTreePayload> {
  if (snapshot.entries.length === 0) {
    return buildUploadTreeFromFileList(snapshot.fallbackFiles, {
      filterSystemJunk: true,
    });
  }

  const folderSet = new Set<string>();
  const files: UploadTreeFile[] = [];
  let skippedSystemCount = 0;

  async function walkEntry(
    entry: FileSystemEntry,
    parentPath: string,
  ): Promise<void> {
    if (isDirectoryEntry(entry)) {
      if (isSystemJunkDir(entry.name)) {
        skippedSystemCount += 1;
        return;
      }

      const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
      folderSet.add(currentPath);

      const children = await readAllDirectoryEntries(entry);
      for (const child of children) {
        await walkEntry(child, currentPath);
      }
      return;
    }

    if (isFileEntry(entry)) {
      if (isSystemJunkFile(entry.name)) {
        skippedSystemCount += 1;
        return;
      }

      const file = await readFileEntry(entry);
      files.push({
        file,
        relativeFolderPath: parentPath,
      });
    }
  }

  for (const entry of snapshot.entries) {
    await walkEntry(entry, '');
  }

  return {
    folderPaths: sortFolderPathsTopDown(folderSet),
    files,
    skippedSystemCount,
  };
}
