import type { ReactNode } from 'react';
import { cn } from '../lib/class-name';
import { ScrollContent } from './scroll-content';

interface EdgeFadeScrollContentProps {
  className?: string;
  children: ReactNode;
}

/**
 * ScrollContent under a pinned header: content fades and blurs out as it scrolls up instead of being cut at a hard edge.
 * The fade overlays the scroller rather than living in it: a sticky child still rides the iOS rubber-band pull.
 * At rest it only covers the top padding, so it never dims the first row.
 */
export function EdgeFadeScrollContent({ className, children }: EdgeFadeScrollContentProps) {
  return (
    <div className="relative min-h-0 flex-1">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-linear-to-b from-canvas to-canvas/0 backdrop-blur-xs [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <ScrollContent className={cn('pt-6', className)}>{children}</ScrollContent>
    </div>
  );
}
