import { matchPath, useLocation } from 'react-router';
import { cn } from '../lib/class-name';
import { useInstantSelection } from '../lib/use-instant-selection';

/*
 * The active-tab highlight is one element that slides on a compositor-only transform.
 * Rejected: a shared view-transition name. It froze the whole page in a snapshot for the slide (costly on iPad),
 * could not be interrupted by a quick second tap, and stacked the pill over labels when sliding up.
 */
const SLIDE_STYLE = 'pointer-events-none absolute left-0 top-0 flex transition-transform duration-300 ease-sheet will-change-transform';

export interface NavTarget {
  to: string;
  /** As NavLink `end`: active only on the exact path, not below it. */
  end?: boolean;
}

/** The target under the current URL (-1 when none), moved at the tap rather than after the next page renders. */
export function useActiveNavIndex(targets: NavTarget[]) {
  const { pathname } = useLocation();
  const committedIndex = targets.findIndex(({ to, end = false }) => matchPath({ path: to, end }, pathname));
  return useInstantSelection(committedIndex);
}

interface NavIndicatorProps {
  /** Position among the items; -1 (no tab active, e.g. a detail page) hides the highlight. */
  index: number;
  count: number;
  /** Shape and colour of the highlight inside its item's slot. */
  className: string;
}

/** Highlight for a row of equal-width nav items; place it first inside the `relative` row. */
export function NavRowIndicator({ index, count, className }: NavIndicatorProps) {
  if (index < 0) return null;
  return (
    <span aria-hidden className={cn(SLIDE_STYLE, 'h-full justify-center')} style={{ width: `${100 / count}%`, transform: `translateX(${index * 100}%)` }}>
      <span className={className} />
    </span>
  );
}

interface NavColumnIndicatorProps extends NavIndicatorProps {
  /** The column's gap between items, as a CSS length. */
  gap: string;
}

/** Highlight for a column of equal-height nav items; place it first inside the `relative` column. */
export function NavColumnIndicator({ index, count, gap, className }: NavColumnIndicatorProps) {
  if (index < 0) return null;
  return (
    <span
      aria-hidden
      className={cn(SLIDE_STYLE, 'w-full')}
      style={{ height: `calc((100% - ${count - 1} * ${gap}) / ${count})`, transform: `translateY(calc(${index} * (100% + ${gap})))` }}
    >
      <span className={cn('size-full', className)} />
    </span>
  );
}
