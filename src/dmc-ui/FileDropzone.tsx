import React, { useEffect, useRef, useState } from 'react';
import { FileUp, FolderUp, Loader2, UploadCloud } from 'lucide-react';
import { Button } from './Button';
import {
  buildUploadTreeFromDropSnapshot,
  buildUploadTreeFromFileList,
  captureDragDropSnapshot,
  type UploadTreePayload,
} from '../utils/folderUpload';
import { formatBytes } from '../utils/format';

export interface FileDropzoneProgress {
  phase: 'scanning' | 'folders' | 'files';
  completed: number;
  total: number;
  phaseCurrent: number;
  phaseTotal: number;
  currentName: string;
  currentFileLoaded?: number;
  currentFileTotal?: number;
}

export interface FileDropzoneProps {
  onFilesSelected: (files: File[]) => void;
  onUploadTree?: (payload: UploadTreePayload) => void;
  onError?: (message: string) => void;
  progress?: FileDropzoneProgress | null;
  loading?: boolean;
  disabled?: boolean;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  onFilesSelected,
  onUploadTree,
  onError,
  progress = null,
  loading = false,
  disabled = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    const input = folderInputRef.current;
    if (!input) return;
    input.webkitdirectory = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  const isBusy = loading || scanning;

  const handleSelectedList = (
    fileList: FileList | null,
    isFolderSelection: boolean,
  ) => {
    if (!fileList || fileList.length === 0) return;
    if (onUploadTree) {
      const payload = buildUploadTreeFromFileList(fileList, {
        filterSystemJunk: isFolderSelection,
      });
      if (payload.folderPaths.length === 0 && payload.files.length === 0) {
        onError?.('Выбранная папка не содержит файлов для загрузки.');
      } else {
        onUploadTree(payload);
      }
    } else {
      onFilesSelected(Array.from(fileList));
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (folderInputRef.current) {
      folderInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled || isBusy) return;

    const snapshot = captureDragDropSnapshot(e.dataTransfer);
    if (snapshot.entries.length === 0 && snapshot.fallbackFiles.length === 0) {
      return;
    }

    if (!onUploadTree) {
      if (snapshot.fallbackFiles.length > 0) {
        onFilesSelected(snapshot.fallbackFiles);
      }
      return;
    }

    setScanning(true);
    try {
      const payload = await buildUploadTreeFromDropSnapshot(snapshot);
      setScanning(false);
      if (payload.folderPaths.length === 0 && payload.files.length === 0) {
        onError?.('Перетащенная папка пуста или содержит только системные файлы.');
        return;
      }
      onUploadTree(payload);
    } catch {
      setScanning(false);
      onError?.('Не удалось прочитать содержимое перетащенной папки.');
    }
  };

  const activeProgress: FileDropzoneProgress | null = scanning
    ? {
        phase: 'scanning',
        completed: 0,
        total: 0,
        phaseCurrent: 0,
        phaseTotal: 0,
        currentName: '',
      }
    : progress;

  const showProgressBar = isBusy || Boolean(activeProgress);
  const ratio =
    activeProgress && activeProgress.total > 0
      ? Math.min(1, Math.max(0, activeProgress.completed / activeProgress.total))
      : 0;
  const percent = Math.round(ratio * 100);

  const showCurrentFileProgress =
    activeProgress?.phase === 'files' &&
    Boolean(activeProgress.currentName) &&
    activeProgress.currentFileTotal !== undefined;
  const currentFileLoaded = activeProgress?.currentFileLoaded ?? 0;
  const currentFileTotal = activeProgress?.currentFileTotal ?? 0;
  const currentFileRatio =
    currentFileTotal > 0
      ? Math.min(1, Math.max(0, currentFileLoaded / currentFileTotal))
      : 0;
  const currentFilePercent = Math.round(currentFileRatio * 100);

  const phaseLabel = (() => {
    if (!activeProgress || activeProgress.phase === 'scanning') {
      return 'Сканирование структуры папок…';
    }
    if (activeProgress.phase === 'folders') {
      return `Создание папок (${activeProgress.phaseCurrent} / ${activeProgress.phaseTotal})`;
    }
    return `Загрузка файлов (${activeProgress.phaseCurrent} / ${activeProgress.phaseTotal})`;
  })();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !isBusy) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => void handleDrop(e)}
      className={`rounded-[12px] border border-dashed px-5 py-4 transition-colors duration-150 ${
        dragOver
          ? 'border-[#2196f3] bg-[var(--dmc-color-focus-bg)]'
          : 'border-[var(--dmc-color-chip-idle-border)] bg-[var(--dmc-color-surface)] hover:border-[#2196f3]/70'
      } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-focus-bg)] text-[#2196f3]">
            {isBusy ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <UploadCloud className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[var(--dmc-color-text-primary)]">
              Перетащите файлы или папки целиком сюда
            </p>
            <p className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5">
              Вложенная структура каталогов создастся автоматически в текущей папке
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => handleSelectedList(e.target.files, false)}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => handleSelectedList(e.target.files, true)}
        />

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<FolderUp className="w-4 h-4" />}
            disabled={disabled || isBusy}
            onClick={() => folderInputRef.current?.click()}
          >
            Выбрать папку
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<FileUp className="w-4 h-4" />}
            disabled={disabled || isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            Выбрать файлы
          </Button>
        </div>
      </div>

      {showProgressBar ? (
        <div
          aria-live="polite"
          className="mt-3.5 pt-3 border-t border-[var(--dmc-color-border)] flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-4 text-[12px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-[var(--dmc-color-text-primary)] whitespace-nowrap shrink-0">
                {phaseLabel}
              </span>
              {activeProgress?.currentName ? (
                <>
                  <span
                    aria-hidden="true"
                    className="text-[var(--dmc-color-text-secondary)] shrink-0"
                  >
                    ·
                  </span>
                  <span
                    className="truncate text-[var(--dmc-color-text-secondary)]"
                    title={activeProgress.currentName}
                  >
                    {activeProgress.currentName}
                  </span>
                </>
              ) : null}
            </div>

            {activeProgress && activeProgress.total > 0 ? (
              <span className="font-mono text-[12px] text-[var(--dmc-color-text-secondary)] tabular-nums whitespace-nowrap shrink-0">
                {activeProgress.completed} / {activeProgress.total} · {percent}%
              </span>
            ) : null}
          </div>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={activeProgress?.total || 100}
            aria-valuenow={activeProgress?.completed || 0}
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dmc-color-border)]"
          >
            {activeProgress && activeProgress.total > 0 ? (
              <div
                className="h-full w-full origin-left rounded-full bg-[#2196f3] transition-transform duration-150 ease-out"
                style={{ transform: `scaleX(${ratio})` }}
              />
            ) : (
              <div className="h-full w-1/3 rounded-full bg-[#2196f3]/75 animate-pulse" />
            )}
          </div>

          {showCurrentFileProgress ? (
            <div className="mt-1 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-4 text-[11px] text-[var(--dmc-color-text-secondary)]">
                <span className="truncate">
                  Текущий файл
                </span>
                <span className="font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                  {formatBytes(currentFileLoaded)} / {formatBytes(currentFileTotal)}
                  {currentFileTotal > 0 ? ` · ${currentFilePercent}%` : ''}
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={`Прогресс загрузки файла ${activeProgress.currentName}`}
                aria-valuemin={0}
                aria-valuemax={currentFileTotal || 100}
                aria-valuenow={currentFileLoaded}
                className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dmc-color-border)]"
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-[#2196f3]/80 transition-transform duration-150 ease-out"
                  style={{ transform: `scaleX(${currentFileRatio})` }}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
