import React from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Home, Info } from 'lucide-react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  width?: string;
  render: (row: T) => React.ReactNode;
}

export interface TableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  skeletonCount?: number;
  emptyState?: React.ReactNode;
  onRowClick?: (row: T) => void;
}

export function Table<T>({
  columns,
  data,
  rowKey,
  loading = false,
  skeletonCount = 5,
  emptyState,
  onRowClick,
}: TableProps<T>) {
  if (!loading && data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/70">
            {columns.map((col) => (
              <th
                key={col.key}
                style={col.width ? { width: col.width } : undefined}
                className={`h-10 px-4 text-xs font-semibold text-slate-600 whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white">
          {loading
            ? Array.from({ length: skeletonCount }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="h-11">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-2.5">
                      <div className="h-4 w-3/4 rounded bg-slate-100 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            : data.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`h-11 transition-colors duration-100 ${
                    onRowClick ? 'hover:bg-slate-50 cursor-pointer' : 'hover:bg-slate-50/60'
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2 text-sm text-slate-800 ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
        {icon}
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 max-w-sm text-xs text-slate-500 leading-relaxed">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
};

export interface AlertProps {
  variant?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  onDismiss?: () => void;
}

export const Alert: React.FC<AlertProps> = ({
  variant = 'info',
  title,
  message,
  onDismiss,
}) => {
  const styles = {
    info: 'border-blue-200 bg-blue-50/70 text-slate-900',
    success: 'border-emerald-200 bg-emerald-50/70 text-slate-900',
    warning: 'border-amber-200 bg-amber-50/70 text-slate-900',
    error: 'border-red-200 bg-red-50/70 text-slate-900',
  }[variant];

  const icon = {
    info: <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />,
    success: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />,
    warning: <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />,
    error: <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />,
  }[variant];

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${styles}`}
    >
      {icon}
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold text-xs mb-0.5">{title}</div> : null}
        <p className="text-xs text-slate-700 leading-relaxed">{message}</p>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap"
        >
          Скрыть
        </button>
      ) : null}
    </div>
  );
};

export interface BreadcrumbItem {
  id: string;
  label: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  onNavigate: (index: number) => void;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items, onNavigate }) => {
  return (
    <nav aria-label="Путь к папке" className="flex items-center flex-wrap gap-1 text-sm">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={item.id}>
            {idx > 0 ? <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" /> : null}
            <button
              type="button"
              onClick={() => onNavigate(idx)}
              disabled={isLast}
              className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                isLast
                  ? 'text-slate-900 font-semibold cursor-default'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer'
              }`}
            >
              {idx === 0 ? <Home className="w-3.5 h-3.5 shrink-0" /> : null}
              <span className="max-w-[200px] truncate">{item.label}</span>
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );
};

export interface TabOption {
  key: string;
  label: string;
  icon?: React.ReactNode;
}

export interface SegmentedTabsProps {
  options: TabOption[];
  value: string;
  onChange: (key: string) => void;
}

export const SegmentedTabs: React.FC<SegmentedTabsProps> = ({
  options,
  value,
  onChange,
}) => {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200/80">
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.icon ? <span className="shrink-0">{opt.icon}</span> : null}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
