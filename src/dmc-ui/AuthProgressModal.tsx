import React, { useId } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2 } from 'lucide-react';
import { Button } from './Button';

const DMC_LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/Logo_DMC_512_14f0c466.png`;

export type AuthStepStatus = 'done' | 'active' | 'pending';

export interface AuthProgressStep {
  key: string;
  label: string;
  description?: string;
  status: AuthStepStatus;
}

export interface AuthProgressModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  steps: AuthProgressStep[];
  onCancel?: () => void;
}

export const AuthProgressModal: React.FC<AuthProgressModalProps> = ({
  open,
  title,
  subtitle = 'Защищённая авторизация через Битрикс24',
  steps,
  onCancel,
}) => {
  const titleId = useId();

  if (!open) return null;

  const doneCount = steps.filter((s) => s.status === 'done').length;
  const activeCount = steps.filter((s) => s.status === 'active').length;
  const progressPercent =
    steps.length > 0
      ? Math.min(100, Math.round(((doneCount + activeCount * 0.5) / steps.length) * 100))
      : 35;

  const modalContent = (
    <div
      className="dmc-backdrop-animate fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-busy="true"
    >
      <div className="w-full max-w-md rounded-[12px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] text-[var(--dmc-color-text-primary)] shadow-[var(--dmc-card-shadow)] overflow-hidden">
        {/* Corporate Blue Header with DMC Logo */}
        <div className="bg-gradient-to-r from-[#236192] to-[#1a4b73] px-6 py-5 text-white">
          <div className="flex items-center gap-3.5">
            <div className="inline-flex items-center justify-center rounded-[8px] px-2.5 py-1.5 shadow-xs shrink-0">
              <img
                src={DMC_LOGO_SRC}
                alt="DMC"
                className="h-7 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display text-[16px] font-semibold text-white leading-snug"
              >
                {title}
              </h2>
              <p className="mt-0.5 text-[12px] text-[#bfdbfe] leading-snug truncate">
                {subtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Corporate Blue Progress Line */}
        <div className="h-1 w-full bg-[#2196f3]/15 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#236192] via-[#2196f3] to-[#60a5fa] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Step-by-step Checklist */}
        <div className="px-6 py-5 space-y-2.5">
          {steps.map((step, index) => {
            const isDone = step.status === 'done';
            const isActive = step.status === 'active';

            return (
              <div
                key={step.key}
                className={`flex items-start gap-3 rounded-[8px] px-3.5 py-2.5 border transition-colors duration-150 ${
                  isActive
                    ? 'border-[#2196f3]/40 bg-[var(--dmc-color-focus-bg)]'
                    : isDone
                      ? 'border-[#236192]/20 bg-[var(--dmc-color-surface-subtle)]'
                      : 'border-transparent bg-transparent'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isDone ? (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#236192] text-white">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                  ) : isActive ? (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#2196f3]/15 text-[#2196f3]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    </span>
                  ) : (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] font-mono text-[11px] font-medium text-[var(--dmc-color-text-secondary)] tabular-nums">
                      {index + 1}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[13px] leading-snug ${
                        isActive
                          ? 'font-semibold text-[var(--dmc-color-title)]'
                          : isDone
                            ? 'font-medium text-[var(--dmc-color-text-primary)]'
                            : 'font-normal text-[var(--dmc-color-text-secondary)]'
                      }`}
                    >
                      {step.label}
                    </span>
                    {isDone ? (
                      <span className="text-[11px] font-medium text-[#236192] dark:text-[#60a5fa] whitespace-nowrap shrink-0">
                        Готово
                      </span>
                    ) : null}
                  </div>

                  {isActive && step.description ? (
                    <p className="mt-0.5 text-[12px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
                      {step.description}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {onCancel ? (
          <div className="flex justify-end border-t border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] px-6 py-3">
            <Button variant="secondary" size="sm" onClick={onCancel}>
              Отмена
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
