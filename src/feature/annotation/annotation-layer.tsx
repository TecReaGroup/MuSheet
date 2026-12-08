import { MAX_POINTS_PER_STROKE, type Stroke } from '@contract/api';
import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react';
import { canvasPixelScale } from '@/shared/lib/canvas-pixel-scale';
import { cn } from '@/shared/lib/class-name';
import { ERASER_RADII_PX, strokeStyleFor, useAnnotationToolStore } from './annotation-tool-store';
import { findStrokeAt, paintStrokes } from './stroke-render';

type Point = Stroke['points'][number];

export interface DrawingHandlers {
  onStroke: (stroke: Stroke) => void;
  onErase: (strokeIndex: number) => void;
}

interface AnnotationLayerProps {
  strokes: Stroke[];
  width: number;
  height: number;
  /** Zoom the backing store should be sharp for; CSS size stays width×height. */
  zoom: number;
  /** Present only while editing; without it the layer is display-only and lets gestures through. */
  drawing?: DrawingHandlers;
}

interface ActiveGesture {
  pointerId: number;
  points: Point[];
  /** Captured once per stroke: reading layout on every sample would force a reflow at stylus rate. */
  bounds: DOMRect;
}

// Palm rejection: once a stylus has been seen, fingers stop drawing and go back to turning pages.
let stylusDetected = false;

const NO_PRESSURE = 0.5;
// The live and committed canvases must blend with the page identically, or a stroke changes colour on release.
const PAGE_BLEND_STYLE = 'mix-blend-multiply dark:mix-blend-normal';

function toPoint(event: { clientX: number; clientY: number; pointerType: string; pressure: number }, bounds: DOMRect): Point {
  const pressure = event.pointerType === 'pen' ? event.pressure : NO_PRESSURE;
  return [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height, pressure];
}

export function AnnotationLayer({ strokes, width, height, zoom, drawing }: AnnotationLayerProps) {
  const baseCanvas = useRef<HTMLCanvasElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<ActiveGesture | null>(null);
  const liveFrame = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const pixelScale = canvasPixelScale(width, height, zoom);

  // Layout effect: strokes must land in the same frame as the PDF bitmap they belong to.
  useLayoutEffect(() => {
    if (baseCanvas.current) paintStrokes(baseCanvas.current, strokes, width, height, pixelScale);
  }, [strokes, width, height, pixelScale]);

  useEffect(() => () => cancelAnimationFrame(liveFrame.current), []);

  const shouldDraw = (event: PointerEvent) => {
    if (!drawing) return false;
    if (event.pointerType === 'pen') {
      stylusDetected = true;
      return true;
    }
    if (event.pointerType === 'touch') return !stylusDetected;
    return event.button === 0;
  };

  const eraseAt = ([x, y]: Point) => {
    const radius = ERASER_RADII_PX[useAnnotationToolStore.getState().eraserLevel];
    const index = findStrokeAt(strokesRef.current, x * width, y * height, radius, width, height);
    if (index < 0) return;
    // Later samples in the same event must not hit the index React has not re-rendered away yet.
    strokesRef.current = strokesRef.current.filter((_, strokeIndex) => strokeIndex !== index);
    drawing?.onErase(index);
  };

  const clearLive = () => {
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = 0;
    if (liveCanvas.current) paintStrokes(liveCanvas.current, [], width, height, pixelScale);
  };

  // One repaint per display frame, however many pointer events arrived in it.
  const scheduleLivePaint = () => {
    if (liveFrame.current) return;
    liveFrame.current = requestAnimationFrame(() => {
      liveFrame.current = 0;
      const gesture = active.current;
      const { tool, ...style } = useAnnotationToolStore.getState();
      if (!gesture || !liveCanvas.current || tool === 'eraser') return;
      paintStrokes(liveCanvas.current, [{ tool, points: gesture.points, ...strokeStyleFor(tool, style) }], width, height, pixelScale);
    });
  };

  const finishStroke = () => {
    const gesture = active.current;
    active.current = null;
    clearLive();
    const { tool, ...style } = useAnnotationToolStore.getState();
    if (!gesture || tool === 'eraser' || gesture.points.length === 0) return;
    drawing?.onStroke({ tool, points: gesture.points, ...strokeStyleFor(tool, style) });
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!shouldDraw(event)) return;
    if (active.current) {
      // A second finger means a pinch, not a stroke: drop the stroke and hand both pointers to the stage zoom.
      event.currentTarget.releasePointerCapture(active.current.pointerId);
      active.current = null;
      clearLive();
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = toPoint(event, bounds);
    active.current = { pointerId: event.pointerId, points: [point], bounds };
    if (useAnnotationToolStore.getState().tool === 'eraser') eraseAt(point);
    else scheduleLivePaint();
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const gesture = active.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.stopPropagation();
    // Coalesced events recover the full stylus sample rate (often 240Hz) lost to frame batching.
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const isErasing = useAnnotationToolStore.getState().tool === 'eraser';
    for (const sample of samples) {
      const point = toPoint(sample, gesture.bounds);
      if (isErasing) eraseAt(point);
      else if (gesture.points.length < MAX_POINTS_PER_STROKE) gesture.points.push(point);
    }
    if (!isErasing) scheduleLivePaint();
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (active.current?.pointerId !== event.pointerId) return;
    event.stopPropagation();
    finishStroke();
  };

  return (
    <div className="pointer-events-none absolute inset-0">
      <canvas ref={baseCanvas} style={{ width, height }} className={cn('absolute inset-0', PAGE_BLEND_STYLE)} />
      {/* Mounted only while editing: at full zoom each canvas can cost tens of MB. */}
      {drawing && (
        <canvas
          ref={liveCanvas}
          style={{ width, height }}
          className={cn('pointer-events-auto absolute inset-0 cursor-crosshair touch-none', PAGE_BLEND_STYLE)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      )}
    </div>
  );
}
