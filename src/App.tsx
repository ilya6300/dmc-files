import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { FolderOpen, Newspaper, Shield } from 'lucide-react';
import { AppShell, AuthProgressModal, ThemeProvider, ToastProvider } from '@dmc-ui';
import type { AuthProgressStep, NavItem } from '@dmc-ui';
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

  // Reset redirect overlay if the user returns via browser back-forward cache
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        authStore.cancelRedirect();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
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

  const authProgress = useMemo<{
    open: boolean;
    title: string;
    subtitle: string;
    steps: AuthProgressStep[];
    onCancel?: () => void;
  }>(() => {
    const waitingPermissions =
      authStore.isAuthenticated &&
      !authStore.permissionsLoaded &&
      authStore.isLoadingPermissions;

    if (authStore.isRedirectingToBitrix) {
      return {
        open: true,
        title: 'Переход в Битрикс24',
        subtitle: 'Подготавливаем защищённый запрос авторизации',
        onCancel: () => authStore.cancelRedirect(),
        steps: [
          {
            key: 'bitrix-redirect',
            label: 'Соединение с Битрикс24',
            description: 'Перенаправление на страницу подтверждения учётной записи…',
            status: 'active',
          },
          {
            key: 'token',
            label: 'Получение токена сессии',
            status: 'pending',
          },
          {
            key: 'permissions',
            label: 'Загрузка прав доступа',
            status: 'pending',
          },
        ],
      };
    }

    if (authStore.isExchangingCode || (authStore.authFlow === 'oauth' && waitingPermissions)) {
      const step2Done = !authStore.isExchangingCode;
      return {
        open: true,
        title: 'Вход через Битрикс24',
        subtitle: 'Выполняется проверка авторизации и настройка доступа',
        steps: [
          {
            key: 'bitrix-callback',
            label: 'Проверка ответа Битрикс24',
            status: 'done',
          },
          {
            key: 'token',
            label: 'Получение токена сессии',
            description: 'Обмениваем код подтверждения на защищённую сессию…',
            status: step2Done ? 'done' : 'active',
          },
          {
            key: 'permissions',
            label: 'Загрузка прав доступа',
            description: 'Получаем роли и разрешения учётной записи…',
            status: step2Done ? 'active' : 'pending',
          },
        ],
      };
    }

    if (authStore.isRefreshingOnBoot || waitingPermissions) {
      const step2Done = authStore.isAuthenticated && !authStore.isRefreshingOnBoot;
      return {
        open: true,
        title: 'Восстановление сессии',
        subtitle: 'Проверяем действующий ключ доступа',
        steps: [
          {
            key: 'vault',
            label: 'Проверка сохранённой сессии',
            status: 'done',
          },
          {
            key: 'refresh',
            label: 'Обновление токена сессии',
            description: 'Запрашиваем актуальный токен доступа…',
            status: step2Done ? 'done' : 'active',
          },
          {
            key: 'permissions',
            label: 'Загрузка прав доступа',
            description: 'Синхронизируем права для разделов системы…',
            status: step2Done ? 'active' : 'pending',
          },
        ],
      };
    }

    return {
      open: false,
      title: '',
      subtitle: '',
      steps: [],
    };
  }, [
    authStore,
    authStore.authFlow,
    authStore.isAuthenticated,
    authStore.isExchangingCode,
    authStore.isLoadingPermissions,
    authStore.isRedirectingToBitrix,
    authStore.isRefreshingOnBoot,
    authStore.permissionsLoaded,
  ]);

  if (authStore.isInitializing && !authProgress.open) {
    return <div className="min-h-screen bg-[var(--dmc-color-background)]" />;
  }

  if (!authStore.isAuthenticated) {
    return (
      <>
        <LoginView />
        <AuthProgressModal
          open={authProgress.open}
          title={authProgress.title}
          subtitle={authProgress.subtitle}
          steps={authProgress.steps}
          onCancel={authProgress.onCancel}
        />
      </>
    );
  }

  if (!authStore.permissionsLoaded && authStore.isLoadingPermissions) {
    return (
      <div className="min-h-screen bg-[var(--dmc-color-background)]">
        <AuthProgressModal
          open={authProgress.open}
          title={authProgress.title}
          subtitle={authProgress.subtitle}
          steps={authProgress.steps}
        />
      </div>
    );
  }

  return (
    <>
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
      <AuthProgressModal
        open={authProgress.open}
        title={authProgress.title}
        subtitle={authProgress.subtitle}
        steps={authProgress.steps}
        onCancel={authProgress.onCancel}
      />
    </>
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
