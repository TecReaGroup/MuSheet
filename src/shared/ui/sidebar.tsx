import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '../lib/class-name';
import { NavColumnIndicator, useActiveNavIndex, type NavTarget } from './nav-indicator';

// Matches the list's `gap-1`, so the highlight lands on each link.
const LINK_GAP = '0.25rem';

/** Fixed desktop sidebar; pair the page content with `desktop:pl-64`. */
export function Sidebar({ children }: { children: ReactNode }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-canvas px-4 pb-6 pt-7 desktop:flex">
      {children}
    </aside>
  );
}

export interface SidebarItem extends NavTarget {
  label: string;
  icon: LucideIcon;
}

/** Sidebar links with one highlight that slides to the active link. */
export function SidebarLinkList({ items, className }: { items: SidebarItem[]; className?: string }) {
  const [activeIndex, selectIndex] = useActiveNavIndex(items);
  return (
    <div className={cn('relative flex flex-col gap-1', className)}>
      <NavColumnIndicator index={activeIndex} count={items.length} gap={LINK_GAP} className="rounded-card bg-surface ring-1 ring-border" />
      {items.map(({ to, end, label, icon: Icon }, index) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => selectIndex(index)}
          className={cn(
            'relative flex items-center gap-3 rounded-card px-3 py-2.5 text-body font-medium transition-colors',
            index === activeIndex ? 'text-fg [&_svg]:text-score' : 'text-fg-muted hover:bg-muted hover:text-fg',
          )}
        >
          <Icon className="size-5" />
          {label}
        </NavLink>
      ))}
    </div>
  );
}
