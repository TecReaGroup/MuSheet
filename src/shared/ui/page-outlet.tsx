import { Outlet, useLocation, useMatches } from 'react-router';
import { cn } from '../lib/class-name';

/** Route `handle` for routes that render one page under several paths (e.g. `/library` and `/team`). */
export interface PageHandle {
  pageKey: string;
}

function usePageKey() {
  const { pathname } = useLocation();
  const handle = useMatches().at(-1)?.handle as PageHandle | undefined;
  return handle?.pageKey ?? pathname;
}

/**
 * Route outlet that fades each page in on navigation.
 * Keyed by page, not by search params or by paths sharing a `PageHandle`, so a page whose header stays put
 * (tabs, queries, library ↔ team) stays mounted and refreshes only what changed.
 */
export function PageOutlet({ className }: { className?: string }) {
  return (
    <div key={usePageKey()} className={cn('animate-page-in', className)}>
      <Outlet />
    </div>
  );
}
