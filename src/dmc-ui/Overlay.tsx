import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, X } from 'lucide-react';
import { Button } from './Button';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
  }[size];

  const modalContent = (
    <div
      className="dmc-backdrop-animate fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={`w-full ${widthClass} rounded-[12px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] shadow-[var(--dmc-card-shadow)] flex flex-col max-h-[90vh]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--dmc-color-border)] px-6 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] font-semibold text-[var(--dmc-color-title)] leading-[1.3]"
            >
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-[12px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:border-[#2196f3] hover:text-[#2196f3] hover:bg-[var(--dmc-color-focus-bg)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">{children}</div>

        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] px-6 py-3.5 rounded-b-[12px]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};

export interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
}

/* Equivalent to @dmc/ui SideDrawer with blur backdrop & right slide-in */
export const SideDrawer: React.FC<SideDrawerProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'md',
  closeOnBackdrop = true,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
  }[width];

  const drawerContent = (
    <div
      className="dmc-backdrop-animate fixed inset-0 z-50 flex justify-end"
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
    >
      <aside
        className={`dmc-drawer-animate relative w-full ${widthClass} h-full bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] border-l border-[var(--dmc-color-border)] shadow-[var(--dmc-drawer-shadow)] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--dmc-color-border)] shrink-0">
          <div className="min-w-0">
            {title ? (
              <h2
                id={titleId}
                className="text-[16px] font-semibold text-[var(--dmc-color-title)] leading-[1.3]"
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-1 text-[12px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-secondary)] hover:border-[#2196f3] hover:text-[#2196f3] hover:bg-[var(--dmc-color-focus-bg)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 px-6 py-4 border-t border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] shrink-0">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );

  if (typeof document === 'undefined') return drawerContent;
  return createPortal(drawerContent, document.body);
};

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  danger = false,
  loading = false,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[14px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
        {description}
      </p>
    </Modal>
  );
};

export interface DropdownMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export interface DropdownMenuProps {
  items: DropdownMenuItem[];
  ariaLabel?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  items,
  ariaLabel = 'Действия',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    right: number;
    bottom?: number;
    top?: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuHeight = menuRef.current?.offsetHeight || items.length * 36 + 10;
      const right = Math.max(8, window.innerWidth - rect.right);

      // Prefer opening upwards; flip downwards only if there isn't room above
      const canOpenUpwards = rect.top >= menuHeight + 12;
      if (canOpenUpwards || rect.top >= window.innerHeight - rect.bottom) {
        setCoords({
          right,
          bottom: Math.max(8, window.innerHeight - rect.top + 4),
        });
      } else {
        setCoords({
          right,
          top: Math.min(window.innerHeight - menuHeight - 8, rect.bottom + 4),
        });
      }
    };

    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] text-[var(--dmc-color-text-secondary)] hover:text-[#2196f3] hover:bg-[var(--dmc-color-focus-bg)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)]"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={
                coords
                  ? {
                      right: coords.right,
                      ...(coords.bottom !== undefined
                        ? { bottom: coords.bottom }
                        : { top: coords.top }),
                    }
                  : { visibility: 'hidden', top: 0, right: 0 }
              }
              className="fixed z-50 w-48 rounded-[8px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] py-1 shadow-[var(--dmc-card-shadow)]"
            >
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                    item.danger
                      ? 'text-[#df2727] hover:bg-[#df2727]/10'
                      : 'text-[var(--dmc-color-text-primary)] hover:bg-[var(--dmc-color-focus-bg)] hover:text-[#2196f3]'
                  }`}
                >
                  {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

