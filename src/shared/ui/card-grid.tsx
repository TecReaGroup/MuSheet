import type { ReactNode } from 'react';
import { cn } from '../lib/class-name';
import { ListCardSkeleton } from './list-card';
import { useArrivesAfterPageOpen } from './page-arrival';
import { SkeletonRegion, skeletonKeys } from './skeleton';

// NOTE: grid-cols-1 (minmax(0,1fr)) is required: the implicit single column is `auto`, which grows to an unbreakable title's full width instead of truncating it.
const GRID_STYLE = 'grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3';

interface CardGridProps {
  children: ReactNode;
  /** Showing the previous list while a new query loads: dims it so the wait reads as in progress. */
  isStale?: boolean;
  className?: string;
}

/** Responsive grid of `ListCard`s; arriving after its page opened, the card contents fade in over the skeleton's frames. */
export function CardGrid({ children, isStale = false, className }: CardGridProps) {
  const arrivesLate = useArrivesAfterPageOpen();
  return (
    <div aria-busy={isStale} className={cn(GRID_STYLE, 'transition-opacity duration-200', arrivesLate && 'card-content-fade-in', isStale && 'opacity-55', className)}>
      {children}
    </div>
  );
}

export function CardGridSkeleton({ count }: { count: number }) {
  return (
    <SkeletonRegion className={GRID_STYLE}>
      {skeletonKeys(count).map(key => <ListCardSkeleton key={key} />)}
    </SkeletonRegion>
  );
}
