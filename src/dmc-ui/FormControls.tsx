import React, { useId } from 'react';
import { Check } from 'lucide-react';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  inputSize?: 'sm' | 'md';
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  hint,
  leftIcon,
  rightSlot,
  inputSize = 'md',
  className = '',
  id,
  ...rest
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const height = inputSize === 'sm' ? 'min-h-[36px] text-[13px]' : 'min-h-[40px] text-[14px]';

  return (
    <div className="flex flex-col gap-1 w-full">
      {label ? (
        <label
          htmlFor={fieldId}
          className="text-[12px] font-medium text-[var(--dmc-color-input-text-muted)]"
        >
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {leftIcon ? (
          <span className="pointer-events-none absolute left-3 text-[var(--dmc-color-input-text-muted)] inline-flex items-center">
            {leftIcon}
          </span>
        ) : null}
        <input
          id={fieldId}
          className={`w-full rounded-[6px] border bg-[var(--dmc-color-surface)] text-[var(--dmc-color-input-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)] transition-[border-color,box-shadow] duration-150 focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed ${
            error
              ? 'border-[#df2727] focus:border-[#df2727]'
              : 'border-[var(--dmc-color-border)] focus:border-[#2196f3] focus:shadow-[var(--dmc-focus-ring)]'
          } ${height} ${leftIcon ? 'pl-9' : 'pl-3'} ${rightSlot ? 'pr-9' : 'pr-3'} ${className}`}
          {...rest}
        />
        {rightSlot ? (
          <span className="absolute right-2 inline-flex items-center">{rightSlot}</span>
        ) : null}
      </div>
      {error ? (
        <p className="text-[12px] text-[#df2727] leading-[1.35]">{error}</p>
      ) : hint ? (
        <p className="text-[12px] text-[var(--dmc-color-input-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
};

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  error,
  hint,
  className = '',
  id,
  rows = 5,
  ...rest
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1 w-full">
      {label ? (
        <label
          htmlFor={fieldId}
          className="text-[12px] font-medium text-[var(--dmc-color-input-text-muted)]"
        >
          {label}
        </label>
      ) : null}
      <textarea
        id={fieldId}
        rows={rows}
        className={`w-full rounded-[6px] border bg-[var(--dmc-color-surface)] px-3 py-2 text-[14px] text-[var(--dmc-color-input-text-primary)] placeholder:text-[var(--dmc-color-input-text-muted)] transition-[border-color,box-shadow] duration-150 focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed ${
          error
            ? 'border-[#df2727] focus:border-[#df2727]'
            : 'border-[var(--dmc-color-border)] focus:border-[#2196f3] focus:shadow-[var(--dmc-focus-ring)]'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-[12px] text-[#df2727] leading-[1.35]">{error}</p>
      ) : hint ? (
        <p className="text-[12px] text-[var(--dmc-color-input-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
};

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  placeholder?: string;
  error?: string;
  selectSize?: 'sm' | 'md';
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  placeholder,
  error,
  selectSize = 'md',
  className = '',
  id,
  ...rest
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const height = selectSize === 'sm' ? 'min-h-[36px] text-[13px]' : 'min-h-[40px] text-[14px]';

  return (
    <div className="flex flex-col gap-1 w-full">
      {label ? (
        <label
          htmlFor={fieldId}
          className="text-[12px] font-medium text-[var(--dmc-color-input-text-muted)]"
        >
          {label}
        </label>
      ) : null}
      <select
        id={fieldId}
        className={`w-full rounded-[6px] border bg-[var(--dmc-color-surface)] px-3 text-[var(--dmc-color-input-text-primary)] transition-[border-color,box-shadow] duration-150 focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed ${
          error
            ? 'border-[#df2727]'
            : 'border-[var(--dmc-color-border)] focus:border-[#2196f3] focus:shadow-[var(--dmc-focus-ring)]'
        } ${height} ${className}`}
        {...rest}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? <p className="text-[12px] text-[#df2727]">{error}</p> : null}
    </div>
  );
};

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`flex items-start gap-3 select-none ${
        disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`mt-0.5 w-5 h-5 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] ${
          checked
            ? 'bg-[#2196f3] border-[#2196f3] text-white'
            : 'bg-[var(--dmc-color-surface)] border-[var(--dmc-color-chip-idle-border)] hover:border-[#2196f3]'
        }`}
      >
        {checked ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
      </button>
      <div className="min-w-0">
        <div className="text-[14px] font-medium text-[var(--dmc-color-text-primary)] leading-snug">
          {label}
        </div>
        {description ? (
          <div className="text-[12px] text-[var(--dmc-color-text-secondary)] mt-0.5 leading-relaxed">
            {description}
          </div>
        ) : null}
      </div>
    </label>
  );
};

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/* Equivalent to @dmc/ui Toggle (36x20 track, 16px knob) */
export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
}) => {
  const id = useId();
  return (
    <div className="inline-flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label || 'Переключатель'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[20px] w-[36px] shrink-0 rounded-[20px] transition-colors duration-200 focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
          checked ? 'bg-[#2196f3]' : 'bg-[var(--dmc-color-toggle-track-off)]'
        }`}
      >
        <span
          className={`pointer-events-none absolute top-[2px] left-[2px] h-[16px] w-[16px] rounded-full bg-[var(--dmc-color-knob)] transition-transform duration-200 ${
            checked ? 'translate-x-[16px]' : 'translate-x-0'
          }`}
        />
      </button>
      {label ? (
        <label
          htmlFor={id}
          className="text-[14px] text-[var(--dmc-color-text-primary)] cursor-pointer select-none"
        >
          {label}
        </label>
      ) : null}
    </div>
  );
};

export interface RadioBtnItem {
  name: string;
  active: boolean;
  highlight?: boolean;
  icon?: React.ReactNode;
  action: () => void;
}

export interface RadioBtnProps {
  items: RadioBtnItem[];
}

/* Equivalent to @dmc/ui RadioBtn chip group */
export const RadioBtn: React.FC<RadioBtnProps> = ({ items }) => {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.map((item) => (
        <button
          key={item.name}
          type="button"
          onClick={item.action}
          aria-pressed={item.active}
          className={`inline-flex items-center justify-center gap-1.5 px-[14px] py-[8px] min-h-[34px] text-[13px] font-medium rounded-[6px] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] ${
            item.active
              ? 'border-[#2196f3] text-[#2196f3] bg-[var(--dmc-color-focus-bg)]'
              : item.highlight
                ? 'border-[#2196f3] text-[#2196f3] bg-transparent'
                : 'border-[var(--dmc-color-chip-idle-border)] text-[var(--dmc-color-chip-idle-text)] bg-transparent hover:border-[#2196f3]/60'
          }`}
        >
          {item.icon ? <span className="shrink-0 inline-flex items-center">{item.icon}</span> : null}
          <span>{item.name}</span>
        </button>
      ))}
    </div>
  );
};
