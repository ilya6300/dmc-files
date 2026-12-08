import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2196f3] text-white border border-transparent hover:bg-[#1b7fd1] active:bg-[#176db4] disabled:opacity-55',
  secondary:
    'bg-transparent text-[var(--dmc-color-text-primary)] border border-[var(--dmc-color-chip-idle-border)] hover:bg-[var(--dmc-color-focus-bg)] hover:border-[#2196f3]/50 disabled:opacity-55',
  outline:
    'bg-transparent text-[var(--dmc-color-text-primary)] border border-[var(--dmc-color-chip-idle-border)] hover:bg-[var(--dmc-color-focus-bg)] hover:border-[#2196f3]/50 disabled:opacity-55',
  ghost:
    'bg-transparent text-[var(--dmc-color-text-secondary)] border border-transparent hover:bg-[var(--dmc-color-focus-bg)] hover:text-[var(--dmc-color-text-primary)] disabled:opacity-50',
  danger:
    'bg-[#df2727] text-white border border-transparent hover:bg-[#be2121] active:bg-[#a31b1b] disabled:opacity-55',
  success:
    'bg-[#3cab42] text-white border border-transparent hover:bg-[#339338] active:bg-[#2a7c2f] disabled:opacity-55',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-[34px] px-3 text-[12px] gap-1.5',
  md: 'min-h-[40px] px-4 text-[14px] gap-2',
  lg: 'min-h-[44px] px-6 text-[15px] gap-2.5',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  disabled,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-[6px] font-medium leading-[1.35] whitespace-nowrap shrink-0 transition-[background-color,border-color,box-shadow,color] duration-150 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] disabled:cursor-not-allowed cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : leftIcon ? (
        <span className="shrink-0 inline-flex items-center">{leftIcon}</span>
      ) : null}
      {children ? <span className="truncate">{children}</span> : null}
      {!loading && rightIcon ? (
        <span className="shrink-0 inline-flex items-center">{rightIcon}</span>
      ) : null}
    </button>
  );
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'ghost' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  variant = 'ghost',
  size = 'sm',
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const styles = {
    ghost:
      'text-[var(--dmc-color-text-secondary)] hover:text-[#2196f3] hover:bg-[var(--dmc-color-focus-bg)] border border-transparent',
    secondary:
      'text-[var(--dmc-color-text-primary)] bg-[var(--dmc-color-surface)] border border-[var(--dmc-color-border)] hover:border-[#2196f3] hover:text-[#2196f3] hover:bg-[var(--dmc-color-focus-bg)]',
    danger:
      'text-[#df2727] hover:bg-[#df2727]/10 border border-transparent',
  }[variant];

  const dims = size === 'sm' ? 'w-9 h-9' : 'w-10 h-10';

  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded-[6px] transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${dims} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
