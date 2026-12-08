import React, { useEffect, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { Button } from './Button';

export const BrandLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="6" fill="#1D4ED8" />
        <rect x="6" y="6" width="6" height="6" rx="1" fill="#FFFFFF" />
        <rect x="16" y="6" width="6" height="6" rx="1" fill="#93C5FD" />
        <rect x="6" y="16" width="6" height="6" rx="1" fill="#93C5FD" />
        <rect x="16" y="16" width="6" height="6" rx="1" fill="#FFFFFF" />
      </svg>
      <span className="font-display text-base font-bold tracking-tight text-slate-900">
        {compact ? 'DMC' : 'DMC Exchange'}
      </span>
    </div>
  );
};

export interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
}

export interface AppShellProps {
  navItems: NavItem[];
  activeNavKey: string;
  onSelectNav: (key: string) => void;
  onLogout: () => void;
  loggingOut?: boolean;
  children: React.ReactNode;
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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const renderNavLinks = (onAfterSelect?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Основная навигация">
      {navItems.map((item) => {
        const active = item.key === activeNavKey;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              onSelectNav(item.key);
              onAfterSelect?.();
            }}
            className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active
                ? 'bg-blue-50 text-blue-800'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className={active ? 'text-blue-700' : 'text-slate-500'}>{item.icon}</span>
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center px-6 border-b border-slate-200">
          <BrandLogo />
        </div>
        <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>
        <div className="border-t border-slate-200 p-4">
          <Button
            variant="ghost"
            fullWidth
            loading={loggingOut}
            leftIcon={<LogOut className="w-4 h-4" />}
            onClick={onLogout}
            className="justify-start text-slate-700 hover:text-red-700 hover:bg-red-50"
          >
            Выйти
          </Button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-40 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
        <BrandLogo />
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Закрыть меню' : 'Открыть меню'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div
          className="lg:hidden fixed inset-0 top-14 z-30 bg-slate-900/30"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] h-full bg-white border-r border-slate-200 flex flex-col justify-between">
            {renderNavLinks(() => setMobileMenuOpen(false))}
            <div className="border-t border-slate-200 p-4">
              <Button
                variant="secondary"
                fullWidth
                loading={loggingOut}
                leftIcon={<LogOut className="w-4 h-4" />}
                onClick={onLogout}
              >
                Выйти
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <main className="flex-1 mx-auto w-full max-w-[1200px] px-4 sm:px-8 py-6 sm:py-8">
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
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm text-slate-600">{description}</p>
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
  className?: string;
  padding?: 'none' | 'md' | 'lg';
}

export const Surface: React.FC<SurfaceProps> = ({
  children,
  className = '',
  padding = 'none',
}) => {
  const pad = {
    none: '',
    md: 'p-5',
    lg: 'p-6 sm:p-8',
  }[padding];

  return (
    <div className={`rounded-lg border border-slate-200 bg-white overflow-hidden ${pad} ${className}`}>
      {children}
    </div>
  );
};

export const Divider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <hr className={`border-0 border-t border-slate-200 ${className}`} />
);
