import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => {
      const next = [...prev.slice(-3), { ...toast, id }];
      if (prev.length >= 4) {
        const evicted = prev.slice(0, prev.length - 3);
        for (const item of evicted) {
          const oldTimer = timersRef.current.get(item.id);
          if (oldTimer !== undefined) {
            window.clearTimeout(oldTimer);
            timersRef.current.delete(item.id);
          }
        }
      }
      return next;
    });
    const timer = window.setTimeout(() => {
      timersRef.current.delete(id);
      dismiss(id);
    }, 4500);
    timersRef.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo(() => ({ pushToast }), [pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((t) => {
          const variant = t.variant ?? 'info';
          const styles: Record<ToastVariant, string> = {
            info: 'border-[#2196f3]/40 bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)]',
            success: 'border-[#3cab42]/45 bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)]',
            warning: 'border-[#f0b323]/55 bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)]',
            error: 'border-[#df2727]/45 bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)]',
          };
          const icons: Record<ToastVariant, React.ReactNode> = {
            info: <Info className="w-4 h-4 text-[#2196f3] shrink-0 mt-0.5" />,
            success: <CheckCircle2 className="w-4 h-4 text-[#3cab42] shrink-0 mt-0.5" />,
            warning: <AlertCircle className="w-4 h-4 text-[#f0b323] shrink-0 mt-0.5" />,
            error: <AlertCircle className="w-4 h-4 text-[#df2727] shrink-0 mt-0.5" />,
          };
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-[10px] border px-4 py-3 shadow-[var(--dmc-card-shadow)] transition-all duration-150 ${styles[variant]}`}
            >
              {icons[variant]}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[var(--dmc-color-text-primary)] leading-snug">
                  {t.title}
                </p>
                {t.description ? (
                  <p className="mt-0.5 text-[12px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                    {t.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Закрыть уведомление"
                className="text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] transition-colors p-0.5 rounded focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
