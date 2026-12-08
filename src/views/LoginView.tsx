import React from 'react';
import { observer } from 'mobx-react-lite';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Alert, BrandLogo, Button, Surface, ThemeSelect } from '@dmc-ui';
import { useStores } from '../stores/RootStore';

export const LoginView: React.FC = observer(() => {
  const { authStore } = useStores();

  return (
    <div className="min-h-screen bg-[var(--dmc-color-background)] text-[var(--dmc-color-text-primary)] flex flex-col justify-center items-center px-4 py-12 relative">
      <div className="absolute top-4 right-4">
        <ThemeSelect compact />
      </div>

      <div className="w-full max-w-md">
        <div className="mb-7 flex justify-center">
          <div className="inline-flex items-center gap-3 rounded-[12px] bg-[#212529] px-5 py-3 shadow-[var(--dmc-card-shadow)]">
            <BrandLogo onDark subtitle="файлообменник" />
          </div>
        </div>

        <Surface padding="lg">
          {authStore.isExchangingCode ? (
            <div className="flex flex-col items-center py-8 text-center">
              <Loader2 className="w-8 h-8 text-[#2196f3] animate-spin" />
              <h1 className="mt-4 font-display text-[18px] font-semibold text-[var(--dmc-color-title)]">
                Выполняется вход
              </h1>
              <p className="mt-1.5 text-[14px] text-[var(--dmc-color-text-secondary)]">
                Проверяем авторизацию Битрикс24 и получаем параметры доступа…
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              <h1 className="font-display text-[20px] font-bold text-[var(--dmc-color-title)] tracking-tight">
                Корпоративный файлообменник
              </h1>
              <p className="mt-2 text-[14px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                Для доступа к корпоративным документам и новостям войдите с помощью учётной записи Битрикс24.
              </p>

              {authStore.authError ? (
                <div className="mt-5">
                  <Alert
                    variant="error"
                    message={authStore.authError}
                    onDismiss={() => authStore.clearError()}
                  />
                </div>
              ) : null}

              <div className="mt-6">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  rightIcon={<ExternalLink className="w-4 h-4" />}
                  onClick={() => authStore.loginWithBitrix()}
                >
                  Авторизоваться через битрикс
                </Button>
              </div>
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
});
