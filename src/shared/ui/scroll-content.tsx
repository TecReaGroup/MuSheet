import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { cn } from '../lib/class-name';
import { useScrollActivity } from '../lib/use-scroll-activity';

// Module-level so offsets survive the container remounting with each page.
const OFFSET_BY_HISTORY_ENTRY = new Map<string, number>();

/**
 * Each history entry keeps its own scroll offset: a new page opens at the top, and Back returns to where the list was left.
 * Search-param changes (tabs, queries) stay on the same page and keep the offset.
 */
function useScrollRestoration(ref: RefObject<HTMLElement | null>) {
  const { pathname, key } = useLocation();
  const entryKey = useRef(key);

  // Declared first: on a page change the save below still sees the old entry, the restore the new one.
  useLayoutEffect(() => {
    entryKey.current = key;
  }, [key]);

  useLayoutEffect(() => {
    const element = ref.current!;
    element.scrollTop = OFFSET_BY_HISTORY_ENTRY.get(entryKey.current) ?? 0;
    return () => {
      OFFSET_BY_HISTORY_ENTRY.set(entryKey.current, element.scrollTop);
    };
  }, [ref, pathname]);
}

interface ScrollContentProps {
  className?: string;
  children: ReactNode;
}

/**
 * The page's scroll container; give it a bounded height (an `h-dvh overflow-hidden` frame).
 * The document itself never scrolls, so every page gets the same thin scrollbar.
 */
export function ScrollContent({ className, children }: ScrollContentProps) {
  const ref = useRef<HTMLElement>(null);
  useScrollActivity(ref);
  useScrollRestoration(ref);
  return (
    <main ref={ref} className={cn('thin-scroll h-full overflow-y-auto overflow-x-clip overscroll-contain', className)}>
      {children}
    </main>
  );
}
