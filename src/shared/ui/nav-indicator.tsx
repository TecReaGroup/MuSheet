import type { CSSProperties } from 'react';
import { cn } from '../lib/class-name';

/*
 * Tab navigations run as view transitions (NavLink `viewTransition`), and the active pill carries one shared
 * transition name so the browser slides it from the old tab to the new one instead of cross-fading two pills.
 * A named group paints above the root snapshot, so each item's label needs its own name too, or the sliding
 * pill would cover it mid-transition. Only one nav is rendered per layout, so the names stay unique.
 */
const INDICATOR_TRANSITION_NAME = 'nav-indicator';

/** Active-item backdrop; place it first inside a `relative` nav item. */
export function NavIndicator({ className }: { className?: string }) {
  return <span aria-hidden className={cn('absolute inset-0', className)} style={{ viewTransitionName: INDICATOR_TRANSITION_NAME }} />;
}

export function navItemTransitionStyle(name: string): CSSProperties {
  return { viewTransitionName: `nav-item-${name}`, viewTransitionClass: 'nav-item' };
}
