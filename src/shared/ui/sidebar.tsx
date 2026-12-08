import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '../lib/class-name';
import { NavIndicator, navItemTransitionStyle } from './nav-indicator';

/** Fixed desktop sidebar; pair the page content with `desktop:pl-64`. */
export function Sidebar({ children }: { children: ReactNode }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-canvas px-4 pb-6 pt-7 desktop:flex">
      {children}
    </aside>
  );
}

interface SidebarLinkProps {
  /** Unique among the links on screen; names the label's view transition. */
  name: string;
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export function SidebarLink({ name, to, label, icon: Icon, end }: SidebarLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      viewTransition
      className={({ isActive }) => cn(
        'relative flex items-center rounded-card px-3 py-2.5 text-body font-medium transition-colors',
        isActive ? 'text-fg [&_svg]:text-score' : 'text-fg-muted hover:bg-muted hover:text-fg',
      )}
    >
      {({ isActive }) => (
        <>
          {isActive && <NavIndicator className="rounded-card bg-surface ring-1 ring-border" />}
          <span className="relative flex items-center gap-3" style={navItemTransitionStyle(name)}>
            <Icon className="size-5" />
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}
