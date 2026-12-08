import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type DmcTheme = 'light' | 'dark' | 'gray';

export const THEME_OPTIONS: Array<{ value: DmcTheme; label: string }> = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'gray', label: 'Серая' },
];

const THEME_STORAGE_KEY = 'dmc-ui-theme';

interface ThemeContextValue {
  theme: DmcTheme;
  setTheme: (next: DmcTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  toggleTheme: () => {},
});

function readStoredTheme(fallback: DmcTheme): DmcTheme {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'gray') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: DmcTheme;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = 'light',
}) => {
  const [theme, setThemeState] = useState<DmcTheme>(() => readStoredTheme(defaultTheme));

  const setTheme = useCallback((next: DmcTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: DmcTheme = prev === 'light' ? 'dark' : 'light';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-dmc-theme', theme);
    if (theme === 'dark' || theme === 'gray') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      <div className="dmc-ui-root min-h-screen" data-dmc-theme={theme}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export interface ThemeSelectProps {
  compact?: boolean;
  tone?: 'surface' | 'sidebar';
}

export const ThemeSelect: React.FC<ThemeSelectProps> = ({
  compact = false,
  tone = 'surface',
}) => {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const nextMap: Record<DmcTheme, DmcTheme> = {
      light: 'dark',
      dark: 'gray',
      gray: 'light',
    };
    const labelMap: Record<DmcTheme, string> = {
      light: 'Светлая тема',
      dark: 'Тёмная тема',
      gray: 'Серая тема',
    };
    const icon =
      theme === 'light' ? (
        <Sun className="w-4 h-4 text-[#f0b323]" />
      ) : theme === 'dark' ? (
        <Moon className="w-4 h-4 text-[#2196f3]" />
      ) : (
        <Monitor className="w-4 h-4 text-[#94a3b8]" />
      );

    return (
      <button
        type="button"
        onClick={() => setTheme(nextMap[theme])}
        title={`${labelMap[theme]} — переключить`}
        aria-label={`${labelMap[theme]} — переключить`}
        className={
          tone === 'sidebar'
            ? 'inline-flex items-center justify-center w-9 h-9 rounded-[6px] text-[#f8fafc] hover:bg-white/10 transition-colors cursor-pointer'
            : 'inline-flex items-center justify-center w-9 h-9 rounded-[6px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] hover:bg-[var(--dmc-color-focus-bg)] transition-colors cursor-pointer'
        }
      >
        {icon}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1 w-full">
      <span
        className={`text-[11px] font-medium ${
          tone === 'sidebar' ? 'text-[#94a3b8]' : 'text-[var(--dmc-color-text-secondary)]'
        }`}
      >
        Тема оформления
      </span>
      <div
        role="group"
        aria-label="Выбор темы"
        className={`grid grid-cols-3 gap-1 p-1 rounded-[6px] border ${
          tone === 'sidebar'
            ? 'border-white/10 bg-white/5'
            : 'border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]'
        }`}
      >
        {THEME_OPTIONS.map((opt) => {
          const active = opt.value === theme;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTheme(opt.value)}
              className={`px-2 py-1.5 rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#2196f3] text-white'
                  : tone === 'sidebar'
                    ? 'text-[#cbd5e1] hover:text-white hover:bg-white/10'
                    : 'text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
