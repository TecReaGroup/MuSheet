import type { ReactNode } from 'react';
import { cn } from '../lib/class-name';

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Controls docked below the title, e.g. tabs and search. */
  children?: ReactNode;
  className?: string;
}

/** Top-level page header with the large page title. */
export function PageHeader({ title, subtitle, actions, children, className }: PageHeaderProps) {
  return (
    <header className={cn('mb-6 pt-[calc(1.5rem+env(safe-area-inset-top))] desktop:pt-10', className)}>
      {/* Actions align with the title line, so they sit at the same spot whether or not a subtitle follows. */}
      <div className="flex items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate text-[28px] font-bold leading-tight tracking-tight text-fg-title desktop:text-[32px]">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {subtitle && <p className="mt-1 text-sm text-fg-quiet tabular-nums">{subtitle}</p>}
      {children && <div className="mt-5">{children}</div>}
    </header>
  );
}
