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
  const height = inputSize === 'sm' ? 'h-9 text-xs' : 'h-10 text-sm';

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {leftIcon ? (
          <span className="pointer-events-none absolute left-3 text-slate-400 inline-flex items-center">
            {leftIcon}
          </span>
        ) : null}
        <input
          id={fieldId}
          className={`w-full rounded-md border bg-white text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 disabled:bg-slate-50 disabled:text-slate-500 ${
            error ? 'border-red-500 focus:border-red-600 focus:ring-red-500/20' : 'border-slate-300'
          } ${height} ${leftIcon ? 'pl-9' : 'pl-3'} ${rightSlot ? 'pr-9' : 'pr-3'} ${className}`}
          {...rest}
        />
        {rightSlot ? (
          <span className="absolute right-2 inline-flex items-center">{rightSlot}</span>
        ) : null}
      </div>
      {error ? (
        <p className="text-xs text-red-700">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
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
    <div className="flex flex-col gap-1.5 w-full">
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">
          {label}
        </label>
      ) : null}
      <textarea
        id={fieldId}
        rows={rows}
        className={`w-full rounded-md border bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 disabled:bg-slate-50 disabled:text-slate-500 ${
          error ? 'border-red-500 focus:border-red-600 focus:ring-red-500/20' : 'border-slate-300'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-xs text-red-700">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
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
  const height = selectSize === 'sm' ? 'h-9 text-xs' : 'h-10 text-sm';

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">
          {label}
        </label>
      ) : null}
      <select
        id={fieldId}
        className={`w-full rounded-md border bg-white px-3 text-slate-900 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 disabled:bg-slate-50 disabled:text-slate-500 ${
          error ? 'border-red-500' : 'border-slate-300'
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
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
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
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          checked
            ? 'bg-blue-700 border-blue-700 text-white'
            : 'bg-white border-slate-300 hover:border-slate-400'
        }`}
      >
        {checked ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
      </button>
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-900 leading-snug">{label}</div>
        {description ? (
          <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{description}</div>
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

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
}) => {
  const id = useId();
  return (
    <div className="inline-flex items-center gap-2.5">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label ?? 'Переключатель'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-10 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          checked ? 'bg-blue-700' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
      {label ? (
        <label htmlFor={id} className="text-sm text-slate-800 cursor-pointer select-none">
          {label}
        </label>
      ) : null}
    </div>
  );
};
