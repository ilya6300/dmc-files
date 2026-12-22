import React from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Home, Info } from 'lucide-react';

export interface TableColumn<T> {
  key: string;
  header: React.ReactNode;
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
  isRowSelected?: (row: T) => boolean;
  getRowProps?: (row: T) => React.HTMLAttributes<HTMLTableRowElement>;
  fixedLayout?: boolean;
}

export function Table<T>({
  columns,
  data,
  rowKey,
  loading = false,
  skeletonCount = 5,
  emptyState,
  onRowClick,
  isRowSelected,
  getRowProps,
  fixedLayout = false,
}: TableProps<T>) {
  if (!loading && data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table
        className={`w-full border-collapse text-left ${fixedLayout ? 'table-fixed min-w-[600px]' : ''}`}
      >
        <thead>
          <tr className="border-b border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]">
            {columns.map((col) => (
              <th
                key={col.key}
                style={col.width ? { width: col.width } : undefined}
                className={`h-10 px-4 text-[12px] font-semibold text-[var(--dmc-color-text-secondary)] whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)]">
          {loading
            ? Array.from({ length: skeletonCount }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="h-11">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-2.5">
                      <div className="h-4 w-3/4 rounded bg-[var(--dmc-color-border)]/60 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            : data.map((row) => {
                const selected = isRowSelected?.(row) ?? false;
                const extraProps = getRowProps?.(row);
                const extraClassName = extraProps?.className ?? '';
                const handleClick = (e: React.MouseEvent<HTMLTableRowElement>) => {
                  extraProps?.onClick?.(e);
                  if (onRowClick) onRowClick(row);
                };
                return (
                  <tr
                    key={rowKey(row)}
                    {...extraProps}
                    onClick={onRowClick || extraProps?.onClick ? handleClick : undefined}
                    className={`h-11 transition-colors duration-100 ${
                      selected
                        ? 'bg-[var(--dmc-color-focus-bg)]/60'
                        : onRowClick
                          ? 'hover:bg-[var(--dmc-color-focus-bg)]'
                          : 'hover:bg-[var(--dmc-color-surface-subtle)]'
                    } ${onRowClick ? 'cursor-pointer' : ''} ${extraClassName}`}
                  >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2 text-[14px] text-[var(--dmc-color-text-primary)] ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      } ${fixedLayout ? 'overflow-hidden' : ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
                );
              })}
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
      <div className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] text-[#2196f3]">
        {icon}
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-[var(--dmc-color-text-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-sm text-[13px] text-[var(--dmc-color-text-secondary)] leading-relaxed">
        {description}
      </p>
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
    info: 'border-[#2196f3]/40 bg-[#2196f3]/10 text-[var(--dmc-color-text-primary)]',
    success: 'border-[#3cab42]/40 bg-[#3cab42]/10 text-[var(--dmc-color-text-primary)]',
    warning: 'border-[#f0b323]/50 bg-[#f0b323]/12 text-[var(--dmc-color-text-primary)]',
    error: 'border-[#df2727]/40 bg-[#df2727]/10 text-[var(--dmc-color-text-primary)]',
  }[variant];

  const icon = {
    info: <Info className="w-4 h-4 text-[#2196f3] shrink-0 mt-0.5" />,
    success: <CheckCircle2 className="w-4 h-4 text-[#3cab42] shrink-0 mt-0.5" />,
    warning: <AlertCircle className="w-4 h-4 text-[#f0b323] shrink-0 mt-0.5" />,
    error: <AlertCircle className="w-4 h-4 text-[#df2727] shrink-0 mt-0.5" />,
  }[variant];

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-[8px] border px-4 py-3 text-[13px] ${styles}`}
    >
      {icon}
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold text-[13px] mb-0.5">{title}</div> : null}
        <p className="text-[13px] text-[var(--dmc-color-text-primary)] leading-relaxed">{message}</p>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="text-[12px] font-medium text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] cursor-pointer whitespace-nowrap"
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
            {idx > 0 ? (
              <ChevronRight className="w-4 h-4 text-[var(--dmc-color-text-secondary)] shrink-0" />
            ) : null}
            <button
              type="button"
              onClick={() => onNavigate(idx)}
              disabled={isLast}
              className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[13px] font-medium transition-colors whitespace-nowrap ${
                isLast
                  ? 'text-[var(--dmc-color-title)] font-semibold cursor-default'
                  : 'text-[var(--dmc-color-text-secondary)] hover:bg-[var(--dmc-color-focus-bg)] hover:text-[#2196f3] cursor-pointer'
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

/* Styled after @dmc/ui RadioBtn chip group */
export const SegmentedTabs: React.FC<SegmentedTabsProps> = ({
  options,
  value,
  onChange,
}) => {
  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            aria-pressed={active}
            className={`inline-flex items-center gap-2 rounded-[6px] px-[14px] py-[8px] min-h-[36px] text-[13px] font-medium border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:shadow-[var(--dmc-focus-ring)] ${
              active
                ? 'border-[#2196f3] text-[#42a5f5] bg-[#2196f3]/15 shadow-xs'
                : 'border-[var(--dmc-color-chip-idle-border)] text-[var(--dmc-color-chip-idle-text)] bg-transparent hover:border-[#2196f3]/60 hover:text-[var(--dmc-color-text-primary)]'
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
