import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';

const TAP_MAX_MOVE_PX = 10;
const TAP_MAX_DURATION_MS = 300;
const SWIPE_MIN_DISTANCE_PX = 60;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
// Zooming back to within this of 1× snaps to "not zoomed" so swipe-to-turn comes back.
const ZOOM_SNAP = 1.05;
const WHEEL_ZOOM_SPEED = 0.01;
// Wheel zoom has no "fingers lifted" moment, so it re-lays out once the wheel has been quiet this long.
const WHEEL_SETTLE_DELAY_MS = 200;

/** A zoom level plus the viewport's top-left corner in content pixels at that zoom (i.e. a scroll offset). */
interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

interface GestureCallbacks {
  /** `xRatio` is the tap position across the viewport, 0 (left) to 1 (right). */
  onTap: (xRatio: number) => void;
  onSwipe: (direction: 'next' | 'previous') => void;
}

interface TapCandidate {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
}

interface PinchStart {
  distance: number;
  scale: number;
  /** Content point under the fingers' midpoint, in 1× content pixels. */
  anchorX: number;
  anchorY: number;
}

function midpointOf(touches: TouchList, bounds: DOMRect) {
  const [a, b] = [touches[0]!, touches[1]!];
  return {
    x: (a.clientX + b.clientX) / 2 - bounds.left,
    y: (a.clientY + b.clientY) / 2 - bounds.top,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
  };
}

/**
 * Zoom and page-turn gestures for the score stage, which is a native scroll container.
 *
 * Panning a zoomed page is plain native scrolling: it runs on the compositor with the platform's
 * momentum and bounce, so it stays smooth however busy the main thread is (the approach of the
 * PDF.js viewer and Google Docs). JS only handles what the browser cannot:
 * - Pinch (two-finger touch) and ctrl+wheel: while live, the already laid-out content is stretched
 *   with a transform; when the gesture ends the owner re-lays out at `layoutScale` and the scroll
 *   offset is set in the same frame.
 * - Tap and swipe, recognised on Pointer Events; swipe only when not zoomed.
 */
export function useViewerGesture(stageRef: RefObject<HTMLElement | null>, callbacks: GestureCallbacks) {
  const [layoutScale, setLayoutScale] = useState(1);
  const layoutScaleRef = useRef(1);
  const contentElement = useRef<HTMLElement | null>(null);
  const liveView = useRef<ZoomView | null>(null);
  const pendingScroll = useRef<{ x: number; y: number } | null>(null);
  const pinch = useRef<PinchStart | null>(null);
  const wheelTimer = useRef(0);
  const tap = useRef<TapCandidate | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  // Stretches the laid-out content so it looks like `liveView`, without touching layout or scroll.
  const paintLiveView = useCallback(() => {
    const stage = stageRef.current;
    const content = contentElement.current;
    const view = liveView.current;
    if (!stage || !content) return;
    if (!view) {
      content.style.transform = '';
      return;
    }
    const offsetX = stage.scrollLeft - view.x;
    const offsetY = stage.scrollTop - view.y;
    content.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${view.scale / layoutScaleRef.current})`;
  }, [stageRef]);

  const showLiveView = useCallback((next: ZoomView) => {
    const stage = stageRef.current;
    if (!stage) return;
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next.scale));
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    liveView.current = {
      scale,
      x: Math.min(width * scale - width, Math.max(0, next.x)),
      y: Math.min(height * scale - height, Math.max(0, next.y)),
    };
    paintLiveView();
  }, [stageRef, paintLiveView]);

  const currentView = useCallback((): ZoomView => {
    const stage = stageRef.current!;
    return liveView.current ?? { scale: layoutScaleRef.current, x: stage.scrollLeft, y: stage.scrollTop };
  }, [stageRef]);

  // Commits the live view: re-layout happens in React, the scroll offset in the layout effect below.
  const settle = useCallback(() => {
    const view = liveView.current;
    if (!view) return;
    const target = view.scale < ZOOM_SNAP ? { scale: 1, x: 0, y: 0 } : view;
    pendingScroll.current = { x: target.x, y: target.y };
    if (target.scale === layoutScaleRef.current) {
      liveView.current = null;
      stageRef.current?.scrollTo(target.x, target.y);
      pendingScroll.current = null;
      paintLiveView();
      return;
    }
    liveView.current = { ...target };
    setLayoutScale(target.scale);
  }, [stageRef, paintLiveView]);

  // The re-layout, the scroll offset and dropping the stretch must all land in one frame.
  useLayoutEffect(() => {
    layoutScaleRef.current = layoutScale;
    const scroll = pendingScroll.current;
    if (scroll) stageRef.current?.scrollTo(scroll.x, scroll.y);
    pendingScroll.current = null;
    liveView.current = null;
    paintLiveView();
  }, [layoutScale, stageRef, paintLiveView]);

  const resetZoom = useCallback(() => {
    window.clearTimeout(wheelTimer.current);
    pinch.current = null;
    liveView.current = { scale: 1, x: 0, y: 0 };
    settle();
  }, [settle]);

  const contentRef = useCallback((element: HTMLElement | null) => {
    contentElement.current = element;
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    // Touch Events rather than Pointer Events: only a non-passive touchmove can stop the browser
    // scrolling once a second finger joins, while a single finger keeps scrolling natively.
    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      window.clearTimeout(wheelTimer.current);
      tap.current = null;
      const { x, y, distance } = midpointOf(event.touches, stage.getBoundingClientRect());
      const view = currentView();
      pinch.current = { distance, scale: view.scale, anchorX: (view.x + x) / view.scale, anchorY: (view.y + y) / view.scale };
    };
    const handleTouchMove = (event: TouchEvent) => {
      const start = pinch.current;
      if (!start || event.touches.length < 2) return;
      // Not cancelable once the browser has started scrolling for the first finger; let that scroll win.
      if (!event.cancelable) {
        pinch.current = null;
        return;
      }
      event.preventDefault();
      const { x, y, distance } = midpointOf(event.touches, stage.getBoundingClientRect());
      const scale = start.scale * (distance / start.distance);
      showLiveView({ scale, x: start.anchorX * scale - x, y: start.anchorY * scale - y });
    };
    const handleTouchEnd = (event: TouchEvent) => {
      if (!pinch.current || event.touches.length >= 2) return;
      pinch.current = null;
      settle();
    };
    // Trackpad pinch arrives as ctrl+wheel; only a non-passive listener can stop the browser's own page zoom.
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const bounds = stage.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      const view = currentView();
      const scale = view.scale * Math.exp(-event.deltaY * WHEEL_ZOOM_SPEED);
      showLiveView({ scale, x: ((view.x + x) / view.scale) * scale - x, y: ((view.y + y) / view.scale) * scale - y });
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(settle, WHEEL_SETTLE_DELAY_MS);
    };
    // A scroll under a live stretch (e.g. trackpad scroll mid wheel-zoom) moves the content; re-aim the stretch.
    const handleScroll = () => {
      if (liveView.current) paintLiveView();
    };

    stage.addEventListener('touchstart', handleTouchStart, { passive: true });
    stage.addEventListener('touchmove', handleTouchMove, { passive: false });
    stage.addEventListener('touchend', handleTouchEnd);
    stage.addEventListener('touchcancel', handleTouchEnd);
    stage.addEventListener('wheel', handleWheel, { passive: false });
    stage.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.clearTimeout(wheelTimer.current);
      stage.removeEventListener('touchstart', handleTouchStart);
      stage.removeEventListener('touchmove', handleTouchMove);
      stage.removeEventListener('touchend', handleTouchEnd);
      stage.removeEventListener('touchcancel', handleTouchEnd);
      stage.removeEventListener('wheel', handleWheel);
      stage.removeEventListener('scroll', handleScroll);
    };
  }, [stageRef, currentView, showLiveView, settle, paintLiveView]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    // A second pointer makes this a pinch, never a tap or swipe.
    tap.current = event.isPrimary
      ? { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startTime: performance.now() }
      : null;
  };

  // Native scrolling cancels the pointer, so a pan never ends as a tap or swipe.
  const onPointerCancel = (event: PointerEvent<HTMLElement>) => {
    if (tap.current?.pointerId === event.pointerId) tap.current = null;
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const candidate = tap.current;
    if (candidate?.pointerId !== event.pointerId) return;
    tap.current = null;
    const moveX = event.clientX - candidate.startX;
    const moveY = event.clientY - candidate.startY;
    const duration = performance.now() - candidate.startTime;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (Math.hypot(moveX, moveY) < TAP_MAX_MOVE_PX && duration < TAP_MAX_DURATION_MS) {
      callbacksRef.current.onTap((event.clientX - bounds.left) / bounds.width);
    } else if (layoutScaleRef.current === 1 && Math.abs(moveX) > SWIPE_MIN_DISTANCE_PX && Math.abs(moveX) > Math.abs(moveY)) {
      callbacksRef.current.onSwipe(moveX < 0 ? 'next' : 'previous');
    }
  };

  const stageStyle: CSSProperties = {
    overflow: 'auto',
    // Keeps edge bounce and pull-to-refresh from leaking out of the stage.
    overscrollBehavior: 'contain',
    // Unzoomed there is nothing to scroll and a horizontal drag means "turn the page", so JS takes every touch.
    touchAction: layoutScale > 1 ? 'pan-x pan-y' : 'none',
  };

  return {
    /** Attach to the content element; lay it out at `layoutScale`× the stage size. */
    contentRef,
    layoutScale,
    resetZoom,
    /** Spread onto the stage element, which becomes the scroll container. */
    stageProps: { style: stageStyle, onPointerDown, onPointerUp, onPointerCancel },
  };
}
