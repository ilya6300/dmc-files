import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderAsync } from 'docx-preview';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCw,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FileItem } from '../types/api';
import {
  decodeTextBuffer,
  extractDocBinaryText,
  extractRtfText,
  inspectDocFormat,
  type DocContentBlock,
} from '../utils/docParser';
import { formatBytes, getFileFormatLabel, getPreviewKind } from '../utils/format';

export interface FilePreviewModalProps {
  file: FileItem | null;
  open: boolean;
  onClose: () => void;
  onLoadContent: (fileId: string, signal?: AbortSignal) => Promise<Blob>;
  onDownload?: (file: FileItem) => void;
}

interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PreviewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'pdf'; objectUrl: string }
  | { status: 'txt'; text: string; encoding: string; lineCount: number }
  | { status: 'docx'; buffer: ArrayBuffer }
  | { status: 'doc-blocks'; sourceKind: 'cfb' | 'rtf' | 'text'; blocks: DocContentBlock[] }
  | { status: 'doc-html'; safeHtml: string };

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function getInitialRect(): WindowRect {
  if (typeof window === 'undefined') {
    return { x: 80, y: 60, width: 880, height: 640 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(900, Math.max(320, vw - 48));
  const height = Math.min(680, Math.max(360, vh - 48));
  const x = Math.max(12, Math.round((vw - width) / 2));
  const y = Math.max(12, Math.round((vh - height) / 2));
  return { x, y, width, height };
}

function clampRectToViewport(rect: WindowRect): WindowRect {
  if (typeof window === 'undefined') return rect;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minVisibleX = Math.min(160, vw - 24);
  const width = clamp(rect.width, Math.min(360, vw - 16), Math.max(360, vw - 16));
  const height = clamp(rect.height, Math.min(300, vh - 16), Math.max(300, vh - 16));
  const x = clamp(rect.x, -width + minVisibleX, vw - minVisibleX);
  const y = clamp(rect.y, 8, Math.max(8, vh - 56));
  return { x, y, width, height };
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  open,
  onClose,
  onLoadContent,
  onDownload,
}) => {
  const titleId = useId();
  const docxContainerRef = useRef<HTMLDivElement>(null);

  const [rect, setRect] = useState<WindowRect>(() => getInitialRect());
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const [state, setState] = useState<PreviewState>({ status: 'idle' });
  const [docxError, setDocxError] = useState<string | null>(null);
  const [docxRendering, setDocxRendering] = useState(false);
  const [docxZoom, setDocxZoom] = useState(1);
  const [txtWrap, setTxtWrap] = useState(true);
  const [copiedTxt, setCopiedTxt] = useState(false);

  const dragMetaRef = useRef<{
    startPointerX: number;
    startPointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const resizeMetaRef = useRef<{
    startPointerX: number;
    startPointerY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  const wasOpenRef = useRef(false);

  // Center the floating modal on fresh open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setRect(getInitialRect());
      setIsMaximized(false);
      setDocxZoom(1);
    }
    wasOpenRef.current = open;
  }, [open]);

  // Keep modal inside viewport on browser resize
  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      setRect((prev) => clampRectToViewport(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Drag & resize pointer tracking
  useEffect(() => {
    if (!isDragging && !isResizing) return;

    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging && dragMetaRef.current) {
        const dx = e.clientX - dragMetaRef.current.startPointerX;
        const dy = e.clientY - dragMetaRef.current.startPointerY;
        setRect((prev) =>
          clampRectToViewport({
            ...prev,
            x: dragMetaRef.current!.startX + dx,
            y: dragMetaRef.current!.startY + dy,
          }),
        );
      } else if (isResizing && resizeMetaRef.current) {
        const dx = e.clientX - resizeMetaRef.current.startPointerX;
        const dy = e.clientY - resizeMetaRef.current.startPointerY;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        setRect((prev) => {
          const minW = Math.min(420, vw - 24);
          const maxW = Math.max(minW, vw - prev.x - 8);
          const minH = Math.min(320, vh - 24);
          const maxH = Math.max(minH, vh - prev.y - 8);
          return {
            ...prev,
            width: clamp(resizeMetaRef.current!.startWidth + dx, minW, maxW),
            height: clamp(resizeMetaRef.current!.startHeight + dy, minH, maxH),
          };
        });
      }
    };

    const onPointerUp = () => {
      setIsDragging(false);
      setIsResizing(false);
      dragMetaRef.current = null;
      resizeMetaRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isDragging, isResizing]);

  // Fetch & parse file content
  useEffect(() => {
    if (!open || !file) {
      setState({ status: 'idle' });
      setDocxError(null);
      setCopiedTxt(false);
      return;
    }

    const kind = getPreviewKind(file.name, file.mime_type);
    if (!kind) {
      setState({
        status: 'error',
        message: 'Предпросмотр поддерживается только для файлов TXT, DOC, DOCX и PDF.',
      });
      return;
    }

    const controller = new AbortController();
    let createdObjectUrl: string | null = null;
    let active = true;

    setState({ status: 'loading' });
    setDocxError(null);
    setCopiedTxt(false);

    (async () => {
      try {
        const blob = await onLoadContent(file.id, controller.signal);
        if (!active || controller.signal.aborted) return;

        if (kind === 'pdf') {
          const pdfBlob =
            blob.type === 'application/pdf'
              ? blob
              : new Blob([blob], { type: 'application/pdf' });
          createdObjectUrl = URL.createObjectURL(pdfBlob);
          setState({ status: 'pdf', objectUrl: createdObjectUrl });
          return;
        }

        const buffer = await blob.arrayBuffer();
        if (!active || controller.signal.aborted) return;

        if (kind === 'txt') {
          const { text, encoding } = decodeTextBuffer(buffer);
          const lineCount = text === '' ? 0 : text.split(/\r\n|\r|\n/).length;
          setState({ status: 'txt', text, encoding, lineCount });
          return;
        }

        if (kind === 'docx') {
          setState({ status: 'docx', buffer });
          return;
        }

        // kind === 'doc': inspect actual container signature
        const docFormat = inspectDocFormat(buffer);
        if (docFormat === 'docx') {
          setState({ status: 'docx', buffer });
          return;
        }
        if (docFormat === 'rtf') {
          const parsed = extractRtfText(buffer);
          setState({
            status: 'doc-blocks',
            sourceKind: parsed.sourceKind,
            blocks: parsed.blocks,
          });
          return;
        }
        if (docFormat === 'html') {
          const { text } = decodeTextBuffer(buffer);
          const cleanBody = DOMPurify.sanitize(text, {
            WHOLE_DOCUMENT: true,
            FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
          });
          setState({ status: 'doc-html', safeHtml: cleanBody });
          return;
        }
        if (docFormat === 'cfb') {
          const parsed = extractDocBinaryText(buffer);
          setState({
            status: 'doc-blocks',
            sourceKind: parsed.sourceKind,
            blocks: parsed.blocks,
          });
          return;
        }

        const { text } = decodeTextBuffer(buffer);
        const blocks: DocContentBlock[] = text
          .split(/\r\n|\r|\n/)
          .filter((l) => l.trim().length > 0)
          .map((t) => ({ type: 'paragraph', text: t }));
        setState({ status: 'doc-blocks', sourceKind: 'text', blocks });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setState({
          status: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Не удалось загрузить файл для предпросмотра.',
        });
      }
    })();

    return () => {
      active = false;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [file, onLoadContent, open, reloadTick]);

  // Render DOCX buffer into mounted container
  useEffect(() => {
    if (state.status !== 'docx') {
      setDocxRendering(false);
      return;
    }

    const container = docxContainerRef.current;
    if (!container) return;

    let cancelled = false;
    container.innerHTML = '';
    setDocxRendering(true);
    setDocxError(null);

    renderAsync(state.buffer, container, undefined, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      useBase64URL: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
    })
      .then(() => {
        if (!cancelled) setDocxRendering(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setDocxRendering(false);
          setDocxError(
            err instanceof Error
              ? `Не удалось отобразить документ DOCX: ${err.message}`
              : 'Не удалось отобразить документ DOCX.',
          );
        }
      });

    return () => {
      cancelled = true;
      container.innerHTML = '';
    };
  }, [state]);

  const handleHeaderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || isMaximized) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, [data-no-drag="true"]')) {
        return;
      }
      e.preventDefault();
      dragMetaRef.current = {
        startPointerX: e.clientX,
        startPointerY: e.clientY,
        startX: rect.x,
        startY: rect.y,
      };
      setIsDragging(true);
    },
    [isMaximized, rect.x, rect.y],
  );

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || isMaximized) return;
      e.preventDefault();
      e.stopPropagation();
      resizeMetaRef.current = {
        startPointerX: e.clientX,
        startPointerY: e.clientY,
        startWidth: rect.width,
        startHeight: rect.height,
      };
      setIsResizing(true);
    },
    [isMaximized, rect.height, rect.width],
  );

  const handleCopyTxt = useCallback(async () => {
    if (state.status !== 'txt') return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopiedTxt(true);
      window.setTimeout(() => setCopiedTxt(false), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  }, [state]);

  if (!open || !file || typeof document === 'undefined') {
    return null;
  }

  const formatLabel = getFileFormatLabel(file.name, file.mime_type);
  const sizeLabel = formatBytes(file.size ?? file.size_bytes);
  const isInteracting = isDragging || isResizing;

  const modalStyle: React.CSSProperties = isMaximized
    ? {
        left: 16,
        top: 16,
        width: 'calc(100vw - 32px)',
        height: 'calc(100vh - 32px)',
      }
    : {
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
      };

  return createPortal(
    <div className="fixed inset-0 z-50 pointer-events-none">
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        style={modalStyle}
        className="pointer-events-auto absolute flex flex-col rounded-[12px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] shadow-[0_20px_50px_rgba(15,23,42,0.28)] overflow-hidden"
      >
        {/* Draggable Header Bar */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onDoubleClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (!target?.closest('button, [data-no-drag="true"]')) {
              setIsMaximized((v) => !v);
            }
          }}
          className={`flex items-center justify-between gap-3 px-4 py-3 bg-[#236192] text-white select-none shrink-0 ${
            isMaximized
              ? 'cursor-default'
              : isDragging
                ? 'cursor-grabbing'
                : 'cursor-grab'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] bg-white/15 text-white shrink-0"
              aria-hidden="true"
            >
              <FileText className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  id={titleId}
                  title={file.name}
                  className="text-[14px] font-semibold text-white truncate leading-tight"
                >
                  {file.name || 'Предпросмотр документа'}
                </h2>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/80 tabular-nums">
                <span className="font-mono">{formatLabel}</span>
                {sizeLabel !== '—' ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{sizeLabel}</span>
                  </>
                ) : null}
                {!isMaximized ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-white/75">
                      <GripHorizontal className="w-3 h-3" />
                      <span>Перетаскивайте за заголовок</span>
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div
            data-no-drag="true"
            className="flex items-center gap-1.5 shrink-0"
          >
            {onDownload ? (
              <button
                type="button"
                onClick={() => onDownload(file)}
                title="Скачать файл"
                aria-label="Скачать файл"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] bg-white/12 hover:bg-white/22 text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Скачать</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setIsMaximized((v) => !v)}
              title={isMaximized ? 'Восстановить размер' : 'Развернуть окно'}
              aria-label={isMaximized ? 'Восстановить размер' : 'Развернуть окно'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] bg-white/12 hover:bg-white/22 text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {isMaximized ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Закрыть предпросмотр (Esc)"
              aria-label="Закрыть предпросмотр"
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] bg-white/12 hover:bg-[#df2727] text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-toolbar for TXT / DOCX */}
        {state.status === 'txt' ? (
          <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] text-[12px] text-[var(--dmc-color-text-secondary)] shrink-0">
            <div className="flex items-center gap-2 tabular-nums">
              <span className="font-mono">{state.encoding}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{state.lineCount} строк</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTxtWrap((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  txtWrap
                    ? 'border-[#2196f3] bg-[var(--dmc-color-focus-bg)] text-[#2196f3]'
                    : 'border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
                }`}
              >
                <WrapText className="w-3.5 h-3.5" />
                <span>Перенос строк</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyTxt()}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:border-[#2196f3] hover:text-[#2196f3] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedTxt ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#3cab42]" />
                    <span>Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Копировать</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : null}

        {state.status === 'docx' && !docxError ? (
          <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] text-[12px] text-[var(--dmc-color-text-secondary)] shrink-0">
            <span>Документ Word (DOCX)</span>
            <div className="flex items-center gap-1.5 tabular-nums shrink-0">
              <button
                type="button"
                onClick={() => setDocxZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                aria-label="Уменьшить масштаб"
                className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:border-[#2196f3] hover:text-[#2196f3] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDocxZoom(1)}
                title="Сбросить масштаб"
                className="inline-flex items-center justify-center h-7 px-2 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] font-mono text-[12px] text-[var(--dmc-color-text-primary)] hover:border-[#2196f3] cursor-pointer"
              >
                {Math.round(docxZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setDocxZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
                aria-label="Увеличить масштаб"
                className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:border-[#2196f3] hover:text-[#2196f3] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Preview Content Viewport */}
        <div className="relative flex-1 min-h-0 bg-[var(--dmc-color-background)]">
          {/* Transparent shield during drag/resize so iframe never swallows pointer events */}
          {isInteracting ? (
            <div className="absolute inset-0 z-20 cursor-grabbing" aria-hidden="true" />
          ) : null}

          {state.status === 'loading' ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#2196f3]" />
              <p className="text-[13px] font-medium text-[var(--dmc-color-text-secondary)]">
                Загрузка файла для предпросмотра…
              </p>
            </div>
          ) : null}

          {state.status === 'error' ? (
            <div className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center max-w-md mx-auto">
              <div className="w-11 h-11 rounded-[10px] bg-[#df2727]/12 text-[#df2727] flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-[14px] font-semibold text-[var(--dmc-color-text-primary)]">
                  Не удалось открыть предпросмотр
                </p>
                <p className="text-[13px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                  {state.message}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReloadTick((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[13px] font-medium text-[var(--dmc-color-text-primary)] hover:border-[#2196f3] hover:text-[#2196f3] transition-colors cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Повторить</span>
                </button>
                {onDownload ? (
                  <button
                    type="button"
                    onClick={() => onDownload(file)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[6px] bg-[#2196f3] hover:bg-[#1976d2] text-white text-[13px] font-medium transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Скачать</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {state.status === 'pdf' ? (
            <iframe
              src={`${state.objectUrl}#view=FitH`}
              title={file.name}
              className={`w-full h-full border-0 bg-white ${
                isInteracting ? 'pointer-events-none' : ''
              }`}
            />
          ) : null}

          {state.status === 'txt' ? (
            <div className="h-full overflow-auto bg-[var(--dmc-color-surface)] p-5">
              {state.text.length === 0 ? (
                <p className="text-[13px] text-[var(--dmc-color-text-secondary)] italic">
                  Текстовый файл пуст.
                </p>
              ) : (
                <pre
                  className={`font-mono text-[13px] leading-[1.65] text-[var(--dmc-color-text-primary)] m-0 ${
                    txtWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  }`}
                >
                  {state.text}
                </pre>
              )}
            </div>
          ) : null}

          {state.status === 'docx' ? (
            <div className="h-full overflow-auto bg-[#e9edf2] dark:bg-[#15181c]">
              {docxRendering ? (
                <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-[var(--dmc-color-text-secondary)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2196f3]" />
                  <span>Подготовка страниц документа…</span>
                </div>
              ) : null}
              {docxError ? (
                <div className="p-6 max-w-md mx-auto text-center space-y-3">
                  <p className="text-[13px] text-[#df2727] font-medium">{docxError}</p>
                  {onDownload ? (
                    <button
                      type="button"
                      onClick={() => onDownload(file)}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[6px] bg-[#2196f3] hover:bg-[#1976d2] text-white text-[13px] font-medium cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Скачать файл</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div
                ref={docxContainerRef}
                style={{ zoom: docxZoom }}
                className="dmc-docx-host min-h-full"
              />
            </div>
          ) : null}

          {state.status === 'doc-html' ? (
            <iframe
              srcDoc={state.safeHtml}
              sandbox=""
              title={file.name}
              className={`w-full h-full border-0 bg-white ${
                isInteracting ? 'pointer-events-none' : ''
              }`}
            />
          ) : null}

          {state.status === 'doc-blocks' ? (
            <div className="h-full overflow-auto bg-[#e9edf2] dark:bg-[#15181c] p-4 sm:p-6">
              <div className="mx-auto max-w-[780px] min-h-full bg-white text-[#1e293b] rounded-[6px] border border-[#e2e8f0] shadow-[0_2px_10px_rgba(15,23,42,0.12)] px-6 py-7 sm:px-10 sm:py-9">
                <div className="mb-5 pb-3 border-b border-[#e2e8f0] flex items-center justify-between gap-2 text-[12px] text-[#64748b]">
                  <span>
                    {state.sourceKind === 'rtf'
                      ? 'Документ RTF (DOC)'
                      : 'Документ Word 97–2003 (DOC)'}
                  </span>
                  <span>Текстовый предпросмотр</span>
                </div>

                {state.blocks.length === 0 ? (
                  <p className="text-[14px] text-[#64748b] italic">
                    В документе не обнаружено текстового содержимого.
                  </p>
                ) : (
                  <div className="space-y-3 text-[14px] leading-[1.65]">
                    {state.blocks.map((block, idx) => {
                      if (block.type === 'paragraph') {
                        return (
                          <p key={idx} className="whitespace-pre-wrap break-words">
                            {block.text}
                          </p>
                        );
                      }
                      return (
                        <div key={idx} className="overflow-x-auto my-4">
                          <table className="w-full border-collapse text-[13px]">
                            <tbody>
                              {block.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="border-b border-[#cbd5e1]">
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-[#cbd5e1] px-2.5 py-1.5 align-top whitespace-pre-wrap"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* Bottom-Right Resize Grip (only when not maximized) */}
        {!isMaximized ? (
          <div
            onPointerDown={handleResizePointerDown}
            title="Изменить размер окна"
            aria-hidden="true"
            className="absolute right-0 bottom-0 w-5 h-5 z-30 cursor-nwse-resize flex items-end justify-end p-1 text-[var(--dmc-color-text-secondary)] hover:text-[#2196f3]"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        ) : null}
      </section>
    </div>,
    document.body,
  );
};
