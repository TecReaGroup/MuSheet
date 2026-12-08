import { useLocation, useMatches, useOutlet } from 'react-router';
import { FadeSwap } from './page-arrival';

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
 * Route outlet that fades the leaving page out and the next one in on navigation.
 * Keyed by page, not by search params or by paths sharing a `PageHandle`, so a page whose header stays put
 * (tabs, queries, library ↔ team) stays mounted and fades only what changed.
 */
export function PageOutlet({ className }: { className?: string }) {
  return (
    <FadeSwap swapKey={usePageKey()} className={className}>
      {/* useOutlet, not <Outlet />: the element binds its route, so the leaving page keeps rendering itself while it fades out. */}
      {useOutlet()}
    </FadeSwap>
  );
}
