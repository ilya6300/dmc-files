import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { FolderOpen, Loader2, Newspaper, Shield } from 'lucide-react';
import { AppShell, ThemeProvider, ToastProvider } from '@dmc-ui';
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

  // Bootstrap session: handles /auth/callback?ticket=..., /oauth/callback?code=..., and refresh_token check
  useEffect(() => {
    void authStore.bootstrapSession();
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

  if (authStore.isInitializing) {
    return (
      <div className="min-h-screen bg-[var(--dmc-color-background)] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#2196f3] animate-spin" />
        <p className="text-[14px] text-[var(--dmc-color-text-secondary)]">Проверка сессии…</p>
      </div>
    );
  }

  if (!authStore.isAuthenticated) {
    return <LoginView />;
  }

  if (!authStore.permissionsLoaded && authStore.isLoadingPermissions) {
    return (
      <div className="min-h-screen bg-[var(--dmc-color-background)] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#2196f3] animate-spin" />
        <p className="text-[14px] text-[var(--dmc-color-text-secondary)]">
          Загрузка параметров доступа…
        </p>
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
    <ThemeProvider>
      <StoreProvider>
        <ToastProvider>
          <WorkspaceShell />
        </ToastProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
