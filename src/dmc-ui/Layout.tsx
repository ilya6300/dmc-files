import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut, Menu, X } from 'lucide-react';
import { ThemeSelect } from './ThemeContext';

const COLLAPSE_STORAGE_KEY = 'dmc-ui-header-collapsed';

export const BrandLogo: React.FC<{
  compact?: boolean;
  onDark?: boolean;
  subtitle?: string;
}> = ({ compact = false, onDark = false, subtitle }) => {
  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 min-w-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="6" fill="#2196f3" />
        <rect x="6" y="6" width="6" height="6" rx="1.5" fill="#FFFFFF" />
        <rect x="16" y="6" width="6" height="6" rx="1.5" fill="#f0b323" />
        <rect x="6" y="16" width="6" height="6" rx="1.5" fill="#93C5FD" />
        <rect x="16" y="16" width="6" height="6" rx="1.5" fill="#FFFFFF" />
      </svg>
      {!compact ? (
        <div className="flex flex-col min-w-0 leading-none">
          <span
            className={`font-display text-[19px] font-bold tracking-[0.04em] ${
              onDark ? 'text-[#f8fafc]' : 'text-[var(--dmc-color-text-primary)]'
            }`}
          >
            DMC
          </span>
          {subtitle ? (
            <span
              className={`mt-0.5 text-[11px] font-medium truncate ${
                onDark ? 'text-[#94a3b8]' : 'text-[var(--dmc-color-text-secondary)]'
              }`}
            >
              {subtitle}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  badge?: string | number;
}

export interface AppShellProps {
  navItems: NavItem[];
  activeNavKey: string;
  onSelectNav: (key: string) => void;
  onLogout: () => void;
  loggingOut?: boolean;
  children: React.ReactNode;
}

function readStoredCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const AppShell: React.FC<AppShellProps> = ({
  navItems,
  activeNavKey,
  onSelectNav,
  onLogout,
  loggingOut = false,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => readStoredCollapsed());

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const renderNavItems = (isCollapsed: boolean, onAfterSelect?: () => void) => (
    <nav className="flex flex-col gap-1" aria-label="Основная навигация">
      {navItems.map((item) => {
        const active = item.key === activeNavKey;
        return (
          <button
            key={item.key}
            type="button"
            title={isCollapsed ? item.label : undefined}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              onSelectNav(item.key);
              onAfterSelect?.();
            }}
            className={`flex items-center rounded-[4px] text-[14px] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] ${
              isCollapsed ? 'justify-center px-1.5 py-[9px]' : 'gap-2.5 px-2.5 py-[9px]'
            } ${
              active
                ? 'bg-[#2196f3] text-white'
                : 'text-[#f8fafc] hover:bg-white/[0.08]'
            }`}
          >
            <span
              className={`inline-flex items-center justify-center w-5 h-5 shrink-0 ${
                active ? 'text-white' : 'text-[#94a3b8]'
              }`}
            >
              {item.icon}
            </span>
            {!isCollapsed ? (
              <span className="truncate flex-1 text-left">{item.label}</span>
            ) : null}
            {!isCollapsed && item.badge !== undefined ? (
              <span className="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[#df2727] text-white">
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[var(--dmc-color-background)] text-[var(--dmc-color-text-primary)] flex flex-col md:flex-row">
      {/* Desktop Dark Sidebar Header (dmc-ui Header) */}
      <aside
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 z-30 bg-[#212529] text-[#f8fafc] transition-[width] duration-200 ease-out border-r border-white/10 ${
          collapsed ? 'w-[68px] px-2 pt-4 pb-3' : 'w-[220px] px-2.5 pt-4 pb-3'
        }`}
      >
        <div
          className={`flex items-center min-h-[40px] mb-6 ${
            collapsed ? 'justify-center' : 'px-2'
          }`}
        >
          <BrandLogo
            compact={collapsed}
            onDark
            subtitle={collapsed ? undefined : 'файлообменник'}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {renderNavItems(collapsed)}
        </div>

        <div className="mt-auto pt-3 border-t border-white/10 flex flex-col gap-2.5">
          <div className={collapsed ? 'flex justify-center' : 'px-1'}>
            <ThemeSelect compact={collapsed} tone="sidebar" />
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={onLogout}
            title={collapsed ? 'Выйти' : undefined}
            className={`flex items-center rounded-[4px] text-[13px] font-medium text-[#cbd5e1] hover:bg-white/[0.08] hover:text-[#f0b323] transition-colors cursor-pointer disabled:opacity-50 ${
              collapsed ? 'justify-center px-1.5 py-2' : 'gap-2.5 px-2.5 py-2'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed ? <span className="truncate">Выйти</span> : null}
          </button>

          <div className={`flex ${collapsed ? 'justify-center' : 'justify-end'}`}>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
              title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
              className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-[#94a3b8] hover:bg-white/[0.08] hover:text-[#f8fafc] transition-colors cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Dark Top Bar (dmc-ui mobile header <= 56px) */}
      <header className="md:hidden sticky top-0 z-40 flex h-14 items-center justify-between gap-4 bg-[#212529] text-[#f8fafc] px-4 border-b border-white/10">
        <BrandLogo onDark subtitle="файлообменник" />
        <div className="flex items-center gap-2">
          <ThemeSelect compact tone="sidebar" />
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] text-[#f8fafc] hover:bg-white/10 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Full-Height Dark Menu Overlay */}
      {mobileMenuOpen ? (
        <div className="md:hidden fixed inset-0 top-14 z-30 bg-[#212529] text-[#f8fafc] flex flex-col justify-between p-4 overflow-y-auto">
          <div>{renderNavItems(false, () => setMobileMenuOpen(false))}</div>
          <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
            <ThemeSelect tone="sidebar" />
            <button
              type="button"
              disabled={loggingOut}
              onClick={onLogout}
              className="flex items-center gap-2.5 rounded-[4px] px-3 py-2.5 text-sm font-medium text-[#f8fafc] bg-white/[0.06] hover:bg-white/[0.12] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Выйти</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Content Viewport */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${
          collapsed ? 'md:pl-[68px]' : 'md:pl-[220px]'
        }`}
      >
        <main className="dmc-layout-animate flex-1 mx-auto w-full max-w-[1240px] px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  actions,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--dmc-color-text-primary)]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm text-[var(--dmc-color-text-secondary)]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>
      ) : null}
    </div>
  );
};

export interface SurfaceProps {
  children: React.ReactNode;
  title?: string;
  className?: string;
  padding?: 'none' | 'md' | 'lg';
}

/* Equivalent to @dmc/ui Box */
export const Surface: React.FC<SurfaceProps> = ({
  children,
  title,
  className = '',
  padding = 'none',
}) => {
  const pad = {
    none: '',
    md: 'p-5',
    lg: 'p-6',
  }[padding];

  return (
    <div
      className={`rounded-[12px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] shadow-[var(--dmc-card-shadow)] overflow-hidden ${pad} ${className}`}
    >
      {title ? (
        <div className="text-[16px] font-semibold text-[var(--dmc-color-title)] mb-2.5">
          {title}
        </div>
      ) : null}
      {children}
    </div>
  );
};

export const Box = Surface;

export const Divider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <hr className={`border-0 border-t border-[var(--dmc-color-border)] ${className}`} />
);
