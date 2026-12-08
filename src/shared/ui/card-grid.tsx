import type { ReactNode } from 'react';
import { cn } from '../lib/class-name';
import { ListCardSkeleton } from './list-card';
import { SkeletonRegion, skeletonKeys } from './skeleton';

// NOTE: grid-cols-1 (minmax(0,1fr)) is required: the implicit single column is `auto`, which grows to an unbreakable title's full width instead of truncating it.
const GRID_STYLE = 'grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3';

/** Responsive grid of `ListCard`s; rises in on mount so it eases in over its skeleton. */
export function CardGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(GRID_STYLE, 'animate-rise-in', className)}>{children}</div>;
}

export function CardGridSkeleton({ count }: { count: number }) {
  return (
    <SkeletonRegion className={GRID_STYLE}>
      {skeletonKeys(count).map(key => <ListCardSkeleton key={key} />)}
    </SkeletonRegion>
  );
}
