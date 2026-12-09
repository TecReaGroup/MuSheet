import type { Stroke } from '@contract/api';
import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react';
import { cn } from '@/shared/lib/class-name';
import type { Rect } from '@/shared/lib/geometry';
import { ERASER_RADII_PX, strokeStyleFor, useAnnotationToolStore } from './annotation-tool-store';
import { claimDrawingPointer } from './drawing-pointer-arbiter';
import { INK_BLEND_STYLE } from './stroke-canvas';
import { findStrokeAt, releaseLiveCanvas, repaintLiveStroke } from './stroke-render';
import { StrokeSampler } from './stroke-sampler';

export interface DrawingHandlers {
  /** Returns false when the stroke was not kept; its live ink is then cleared here. */
  onStroke: (stroke: Stroke) => boolean;
  onErase: (strokeIndex: number) => void;
}

interface DrawingSurfaceProps {
  /** The page's committed strokes, for the eraser to hit. */
  strokes: Stroke[];
  width: number;
  height: number;
  /**
   * Where and how sharp to paint the stroke in progress: the same region and pixel scale as the topmost committed
   * stroke layer (the zoomed-in detail, or the whole page), so a stroke looks the same while drawn and once lifted.
   */
  inkRegion: Rect;
  inkPixelScale: number;
  drawing: DrawingHandlers;
}

/*
 * Predicted pointer events (getPredictedEvents) are not drawn. Rejected: they swung with every frame, so the tip
 * twitched, and being dropped on release they made the end of a stroke vanish.
 */

// Pencil touches the system may claim: a quick second stroke reads as a double-tap, a still pen as press-and-hold
// (loupe, selection), writing as Scribble. Each claim cancels the pointer mid-stroke and the line breaks.
// `touch-action: none` does not stop these for a stylus on iPadOS; cancelling its touch events does (as tldraw does).
const STYLUS_TOUCH_EVENTS = ['touchstart', 'touchmove', 'touchend'] as const;

// WebKit-only, so absent from TypeScript's DOM types.
type WebKitTouch = Touch & { touchType?: 'direct' | 'stylus' };

function keepStylusFromSystem(event: TouchEvent) {
  // Fingers are left alone: they still pinch and pan the viewer.
  const hasStylus = Array.from(event.changedTouches as ArrayLike<WebKitTouch>).some(touch => touch.touchType === 'stylus');
  if (event.cancelable && hasStylus) event.preventDefault();
}

interface ActiveStroke {
  pointerId: number;
  /** Captured once per stroke: reading layout on every sample would force a reflow at stylus rate. */
  bounds: DOMRect;
  sampler: StrokeSampler;
}

/**
 * Takes pen, mouse and (when enabled) finger input over one page and shows the stroke in progress.
 * Pointers it does not claim are left to the viewer's zoom and pan gestures.
 */
export function DrawingSurface({ strokes, width, height, inkRegion, inkPixelScale, drawing }: DrawingSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  // The ink in progress blends as the layer it will land on does.
  const liveTool = useAnnotationToolStore(state => state.tool);
  const active = useRef<ActiveStroke | null>(null);
  const liveFrame = useRef(0);
  const liveInk = useRef<Rect | null>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const page = { width, height };

  useEffect(() => () => cancelAnimationFrame(liveFrame.current), []);

  // Native listeners: React registers touch listeners as passive, where preventDefault is ignored.
  useEffect(() => {
    const surface = surfaceRef.current!;
    for (const type of STYLUS_TOUCH_EVENTS) surface.addEventListener(type, keepStylusFromSystem, { passive: false });
    return () => {
      for (const type of STYLUS_TOUCH_EVENTS) surface.removeEventListener(type, keepStylusFromSystem);
    };
  }, []);

  const eraseAt = (sample: { clientX: number; clientY: number }, bounds: DOMRect) => {
    const radius = ERASER_RADII_PX[useAnnotationToolStore.getState().eraserLevel];
    // Bounds include the viewer's zoom; the eraser works in page CSS pixels.
    const x = ((sample.clientX - bounds.left) / bounds.width) * width;
    const y = ((sample.clientY - bounds.top) / bounds.height) * height;
    const index = findStrokeAt(strokesRef.current, x, y, radius, width, height);
    if (index < 0) return;
    // Later samples in the same event must not hit the index React has not re-rendered away yet.
    strokesRef.current = strokesRef.current.filter((_, strokeIndex) => strokeIndex !== index);
    drawing.onErase(index);
  };

  const clearLive = () => {
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = 0;
    liveInk.current = null;
    if (canvasRef.current) releaseLiveCanvas(canvasRef.current);
  };

  // A lifted stroke stays on this canvas until the committed layer below has painted it, in the same frame:
  // clearing it on release left a frame with the stroke on neither layer, read as a flicker.
  useLayoutEffect(() => {
    if (!active.current) clearLive();
  }, [strokes]);

  // One repaint per display frame, however many pointer events arrived in it.
  const scheduleLivePaint = () => {
    if (liveFrame.current) return;
    liveFrame.current = requestAnimationFrame(() => {
      liveFrame.current = 0;
      const stroke = active.current;
      const { tool, ...style } = useAnnotationToolStore.getState();
      if (!stroke || !canvasRef.current || tool === 'eraser') return;
      const points = stroke.sampler.livePoints();
      liveInk.current = repaintLiveStroke(canvasRef.current, { tool, points, ...strokeStyleFor(tool, style) }, liveInk.current, page, inkRegion, inkPixelScale);
    });
  };

  const finishStroke = () => {
    const stroke = active.current;
    active.current = null;
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = 0;
    const { tool, ...style } = useAnnotationToolStore.getState();
    const points = stroke?.sampler.finish() ?? [];
    if (tool === 'eraser' || points.length === 0) {
      clearLive();
      return;
    }
    if (!drawing.onStroke({ tool, points, ...strokeStyleFor(tool, style) })) clearLive();
  };

  const abandonStroke = () => {
    active.current = null;
    clearLive();
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (active.current || !claimDrawingPointer(event.nativeEvent, abandonStroke)) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    const sampler = new StrokeSampler(bounds);
    active.current = { pointerId: event.pointerId, bounds, sampler };
    if (useAnnotationToolStore.getState().tool === 'eraser') {
      eraseAt(event, bounds);
      return;
    }
    sampler.add(event.nativeEvent);
    scheduleLivePaint();
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const stroke = active.current;
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    event.stopPropagation();
    // Coalesced events recover the full stylus sample rate (often 240Hz) lost to frame batching.
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const isErasing = useAnnotationToolStore.getState().tool === 'eraser';
    for (const sample of samples) {
      if (isErasing) eraseAt(sample, stroke.bounds);
      else stroke.sampler.add(sample);
    }
    if (!isErasing) scheduleLivePaint();
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (active.current?.pointerId !== event.pointerId) return;
    event.stopPropagation();
    finishStroke();
  };

  // Input covers the whole page; the ink canvas covers only `inkRegion`, which while zoomed is just what is on screen.
  return (
    <div
      ref={surfaceRef}
      style={{ width, height }}
      className="absolute inset-0 cursor-crosshair touch-none select-none [-webkit-touch-callout:none]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Last resort when up and cancel never arrive: a stroke left open would make the surface ignore the next one.
      onLostPointerCapture={onPointerUp}
    >
      <canvas
        ref={canvasRef}
        style={{ left: inkRegion.x, top: inkRegion.y, width: inkRegion.width, height: inkRegion.height }}
        className={cn('pointer-events-none absolute', liveTool !== 'eraser' && INK_BLEND_STYLE[liveTool])}
      />
    </div>
  );
}
