import React, { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { Button } from './Button';

export interface FileDropzoneProps {
  onFilesSelected: (files: File[]) => void;
  loading?: boolean;
  disabled?: boolean;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  onFilesSelected,
  loading = false,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !loading) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!disabled && !loading) {
          handleFiles(e.dataTransfer.files);
        }
      }}
      className={`flex flex-col sm:flex-row items-center justify-between gap-4 rounded-lg border border-dashed px-5 py-4 transition-colors duration-150 ${
        dragOver
          ? 'border-blue-600 bg-blue-50/70'
          : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
      } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-blue-700">
          <UploadCloud className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900">
            Перетащите файлы сюда или выберите с устройства
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Файлы загрузятся в текущую открытую директорию
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      <Button
        variant="secondary"
        size="sm"
        loading={loading}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        Выбрать файл
      </Button>
    </div>
  );
};
