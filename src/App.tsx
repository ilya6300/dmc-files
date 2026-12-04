import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { FolderOpen, Loader2, Newspaper, Shield } from 'lucide-react';
import { AppShell, ToastProvider } from '@dmc-ui';
import type { NavItem } from '@dmc-ui';
import { StoreProvider, useStores } from './stores/RootStore';
import { AdminView } from './views/AdminView';
import { FilesView } from './views/FilesView';
import { LoginView } from './views/LoginView';
import { NewsView } from './views/NewsView';

type SectionKey = 'files' | 'news' | 'admin';

const WorkspaceShell: React.FC = observer(() => {
  const { authStore } = useStores();
  const [activeSection, setActiveSection] = useState<SectionKey>('files');

  // Handle OAuth callback (/oauth/callback?code=...&state=...)
  useEffect(() => {
    const url = new URL(window.location.href);
    const isCallbackPath = url.pathname.replace(/\/+$/, '') === '/oauth/callback';
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');

    if (isCallbackPath && code) {
      void authStore.handleOAuthCallback(code, state).then((ok) => {
        if (ok) {
          window.history.replaceState({}, document.title, '/');
        }
      });
    }
  }, [authStore]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      void authStore.handleBitrixPostMessage(event);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [authStore]);

  const navItems: NavItem[] = useMemo(() => {
    const items: NavItem[] = [
      {
        key: 'files',
        label: 'Файлы',
        icon: <FolderOpen className="w-4 h-4" />,
      },
      {
        key: 'news',
        label: 'Новости',
        icon: <Newspaper className="w-4 h-4" />,
      },
    ];
    if (authStore.canManageUsers) {
      items.push({
        key: 'admin',
        label: 'Администрирование',
        icon: <Shield className="w-4 h-4" />,
      });
    }
    return items;
  }, [authStore.canManageUsers]);

  // If permissions changed and current section is no longer allowed, return to files
  useEffect(() => {
    if (activeSection === 'admin' && !authStore.canManageUsers) {
      setActiveSection('files');
    }
  }, [activeSection, authStore.canManageUsers]);

  if (!authStore.isAuthenticated) {
    return <LoginView />;
  }

  if (!authStore.permissionsLoaded && authStore.isLoadingPermissions) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-blue-700 animate-spin" />
        <p className="text-sm text-slate-600">Загрузка параметров доступа…</p>
      </div>
    );
  }

  return (
    <AppShell
      navItems={navItems}
      activeNavKey={activeSection}
      onSelectNav={(key) => setActiveSection(key as SectionKey)}
      onLogout={() => void authStore.logout()}
      loggingOut={authStore.isLoggingOut}
    >
      {activeSection === 'files' ? <FilesView /> : null}
      {activeSection === 'news' ? <NewsView /> : null}
      {activeSection === 'admin' && authStore.canManageUsers ? <AdminView /> : null}
    </AppShell>
  );
});

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <WorkspaceShell />
      </ToastProvider>
    </StoreProvider>
  );
}
