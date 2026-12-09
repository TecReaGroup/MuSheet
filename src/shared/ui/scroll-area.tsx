import { ScrollArea as ScrollAreaPrimitive } from 'radix-ui';
import { useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { cn } from '../lib/class-name';
import { useScrollActivity } from '../lib/use-scroll-activity';

interface ScrollAreaProps {
  /** Sizes the area; a `max-height` here caps the viewport too. */
  className?: string;
  style?: CSSProperties;
  /** The element that actually scrolls, for callers that track or restore its offset. */
  viewportRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

/**
 * Vertical scroller whose slim bar floats over the content: it takes no width and shows only while the content overflows.
 * Native scrollbars can't do this on desktop (`overflow: overlay` is gone), so Radix draws the bar.
 * Faint at rest, firmer on hover, darker while scrolling.
 */
export function ScrollArea({ className, style, viewportRef, children }: ScrollAreaProps) {
  const ownRef = useRef<HTMLDivElement>(null);
  const ref = viewportRef ?? ownRef;
  useScrollActivity(ref);
  return (
    <ScrollAreaPrimitive.Root type="auto" className={cn('group/scroll relative overflow-hidden', className)} style={style}>
      {/* Radix wraps content in a `display: table` div, which lets long unbreakable lines widen the page; block keeps it at the viewport width. */}
      <ScrollAreaPrimitive.Viewport ref={ref} className="peer/viewport size-full max-h-[inherit] overscroll-contain rounded-[inherit] [&>div]:block!">
        {children}
      </ScrollAreaPrimitive.Viewport>
      {/* The thumb paints with currentColor so the bar's colour can transition. `--scrollbar-bottom-inset` lifts the bar clear of a nav floating over the content's end. */}
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="z-20 mb-[var(--scrollbar-bottom-inset,0px)] flex w-2 touch-none select-none p-0.5 py-2 text-border transition-colors duration-500 group-hover/scroll:text-fg-faint peer-data-scrolling/viewport:text-fg-subtle peer-data-scrolling/viewport:duration-120"
      >
        <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-current" />
      </ScrollAreaPrimitive.Scrollbar>
    </ScrollAreaPrimitive.Root>
  );
}
