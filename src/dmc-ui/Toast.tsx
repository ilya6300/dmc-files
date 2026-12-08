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
      // Clean up timer for any evicted oldest toast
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
            info: 'border-slate-200 bg-white text-slate-900',
            success: 'border-emerald-200 bg-white text-slate-900',
            warning: 'border-amber-200 bg-white text-slate-900',
            error: 'border-red-200 bg-white text-slate-900',
          };
          const icons: Record<ToastVariant, React.ReactNode> = {
            info: <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />,
            success: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />,
            warning: <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />,
            error: <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />,
          };
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-lg border px-4 py-3 shadow-md transition-all duration-150 ${styles[variant]}`}
            >
              {icons[variant]}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 leading-snug">{t.title}</p>
                {t.description ? (
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{t.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Закрыть уведомление"
                className="text-slate-400 hover:text-slate-700 transition-colors p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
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
