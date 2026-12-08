import React from 'react';
import { observer } from 'mobx-react-lite';
import { ExternalLink } from 'lucide-react';
import { Alert, BrandLogo, Button, Surface, ThemeSelect } from '@dmc-ui';
import { useStores } from '../stores/RootStore';

export const LoginView: React.FC = observer(() => {
  const { authStore } = useStores();

  const isBusy = authStore.isRedirectingToBitrix || authStore.isExchangingCode;

  return (
    <div className="min-h-screen bg-[var(--dmc-color-background)] text-[var(--dmc-color-text-primary)] flex flex-col justify-center items-center px-4 py-12 relative">
      <div className="absolute top-4 right-4">
        <ThemeSelect compact />
      </div>

      <div className="w-full max-w-md">
        <div className="mb-7 flex justify-center">
          <div className="inline-flex items-center justify-center rounded-[12px] bg-white border border-[var(--dmc-color-border)] px-6 py-3 shadow-[var(--dmc-card-shadow)]">
            <BrandLogo />
          </div>
        </div>

        <Surface padding="lg">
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
                loading={isBusy}
                rightIcon={<ExternalLink className="w-4 h-4" />}
                onClick={() => authStore.loginWithBitrix()}
              >
                Авторизоваться через битрикс
              </Button>
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
});
