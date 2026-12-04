import React from 'react';
import { observer } from 'mobx-react-lite';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Alert, BrandLogo, Button, Surface } from '@dmc-ui';
import { useStores } from '../stores/RootStore';

export const LoginView: React.FC = observer(() => {
  const { authStore } = useStores();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <BrandLogo />
        </div>

        <Surface padding="lg">
          {authStore.isExchangingCode ? (
            <div className="flex flex-col items-center py-8 text-center">
              <Loader2 className="w-8 h-8 text-blue-700 animate-spin" />
              <h1 className="mt-4 font-display text-lg font-semibold text-slate-900">
                Выполняется вход
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Проверяем авторизацию Битрикс24 и получаем параметры доступа…
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                Корпоративный файлообменник
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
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
