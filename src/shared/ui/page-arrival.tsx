import { createContext, useContext, useLayoutEffect, useRef, useState, type AnimationEvent, type ReactNode } from 'react';
import { cn } from '../lib/class-name';

/*
 * One fade per view switch (a route, a library space, a collection tab): the leaving view fades out, then the incoming
 * one fades in as a whole. Content beneath it that is already there (cache hits) rides that fade; only content that
 * replaces a skeleton later fades in on its own, so nothing fades twice.
 * Out, then in (fade-through), not a cross-fade: overlapping both views needs them stacked in one box, which pages
 * with their own scrollers and pinned headers do not allow. A view-transition snapshot (rejected) stuttered on iPad.
 */

// Matches the skeleton's fade-in delay (`--animate-deferred-in`): content ready before a skeleton could show is not "arriving".
const VIEW_SETTLE_MS = 150;

// Outside a FadeSwap nothing marks an opening view, so every mount counts as arriving late.
const ViewOpenedAtContext = createContext(Number.NEGATIVE_INFINITY);

interface FadeSwapProps {
  /** Changing it fades the current view out and a fresh one in; content under the same key updates in place. */
  swapKey: string;
  className?: string;
  children: ReactNode;
}

/**
 * The view to show for `swapKey`: while a new key waits, the last view shown under the old key, fading out.
 * A tap during the fade-out retargets it; tapping back to the shown key fades that view back in.
 */
function useFadeThrough(swapKey: string, children: ReactNode) {
  const [shownKey, setShownKey] = useState(swapKey);
  const isLeaving = shownKey !== swapKey;
  const lastShownChildren = useRef(children);
  useLayoutEffect(() => {
    if (!isLeaving) lastShownChildren.current = children;
  });
  return {
    key: shownKey,
    className: isLeaving ? 'animate-view-out' : 'animate-view-in',
    children: <ViewOpening>{isLeaving ? lastShownChildren.current : children}</ViewOpening>,
    onAnimationEnd: (event: AnimationEvent) => {
      // Animations inside the view bubble up here too; only the wrapper's own fade-out ends the swap.
      if (isLeaving && event.target === event.currentTarget) setShownKey(swapKey);
    },
  };
}

/** Fades the view out and the next one in whenever `swapKey` changes: route pages, library space, collection tab. */
export function FadeSwap({ swapKey, className, children }: FadeSwapProps) {
  const view = useFadeThrough(swapKey, children);
  return <div key={view.key} className={cn(view.className, className)} onAnimationEnd={view.onAnimationEnd}>{view.children}</div>;
}

interface ResultSwapProps {
  /** Identifies the request (search text, sort) whose result the children show. */
  requestKey: string;
  /** The children still show the previous request's result (`keepPreviousData`) while this one loads. */
  isPlaceholderData: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * FadeSwap for a query's result: fades when a new search or sort lands, not when it is requested (the old result
 * stays, dimmed), and never on a background refresh of the same request, which updates in place.
 */
export function ResultSwap({ requestKey, isPlaceholderData, className, children }: ResultSwapProps) {
  const [landedKey, setLandedKey] = useState(requestKey);
  if (!isPlaceholderData && landedKey !== requestKey) setLandedKey(requestKey);
  return <FadeSwap swapKey={isPlaceholderData ? landedKey : requestKey} className={className}>{children}</FadeSwap>;
}

/** FadeSwap for text inside a heading or paragraph, where a block wrapper is not allowed. */
export function TextFadeSwap({ swapKey, children }: Omit<FadeSwapProps, 'className'>) {
  const view = useFadeThrough(swapKey, children);
  return <span key={view.key} className={view.className} onAnimationEnd={view.onAnimationEnd}>{view.children}</span>;
}

function ViewOpening({ children }: { children: ReactNode }) {
  const [openedAt] = useState(() => performance.now());
  return <ViewOpenedAtContext value={openedAt}>{children}</ViewOpenedAtContext>;
}

/** Whether this component mounted after its view had settled, fixed at mount. */
export function useArrivesAfterPageOpen() {
  const openedAt = useContext(ViewOpenedAtContext);
  const [arrivesLate] = useState(() => performance.now() - openedAt > VIEW_SETTLE_MS);
  return arrivesLate;
}

/** Inline content that may arrive after its view opened (a count, a subtitle); mount it only once the value is there. */
export function ArrivalFadeIn({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn(useArrivesAfterPageOpen() && 'animate-fade-in', className)}>{children}</span>;
}
