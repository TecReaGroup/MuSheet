import { MAX_POINTS_PER_STROKE, type Stroke } from '@contract/api';
import { useEffect, useRef, type PointerEvent } from 'react';
import { canvasPixelScale } from '@/shared/lib/canvas-pixel-scale';
import { cn } from '@/shared/lib/class-name';
import { ERASER_RADII_PX, strokeStyleFor, useAnnotationToolStore } from './annotation-tool-store';
import { claimDrawingPointer } from './drawing-pointer-arbiter';
import { PAGE_BLEND_STYLE } from './stroke-canvas';
import { findStrokeAt, paintStrokes } from './stroke-render';

type Point = Stroke['points'][number];

export interface DrawingHandlers {
  onStroke: (stroke: Stroke) => void;
  onErase: (strokeIndex: number) => void;
}

interface DrawingSurfaceProps {
  /** The page's committed strokes, for the eraser to hit. */
  strokes: Stroke[];
  width: number;
  height: number;
  drawing: DrawingHandlers;
}

interface ActiveStroke {
  pointerId: number;
  points: Point[];
  /** Captured once per stroke: reading layout on every sample would force a reflow at stylus rate. */
  bounds: DOMRect;
  /** Where the browser expects the pointer to go next; drawn live only, never saved, to hide about a frame of lag. */
  predicted: Point[];
}

const NO_PRESSURE = 0.5;

// Bounds come from getBoundingClientRect, which includes the viewer's zoom transform, so points stay page-relative at any zoom.
function toPoint(event: { clientX: number; clientY: number; pointerType: string; pressure: number }, bounds: DOMRect): Point {
  const pressure = event.pointerType === 'pen' ? event.pressure : NO_PRESSURE;
  return [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height, pressure];
}

/**
 * Takes pen, mouse and (when enabled) finger input over one page and shows the stroke in progress.
 * Pointers it does not claim are left to the viewer's zoom and pan gestures.
 */
export function DrawingSurface({ strokes, width, height, drawing }: DrawingSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const active = useRef<ActiveStroke | null>(null);
  const liveFrame = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const pixelScale = canvasPixelScale(width, height);
  const page = { width, height };
  const fullPage = { x: 0, y: 0, width, height };

  useEffect(() => () => cancelAnimationFrame(liveFrame.current), []);

  const eraseAt = ([x, y]: Point) => {
    const radius = ERASER_RADII_PX[useAnnotationToolStore.getState().eraserLevel];
    const index = findStrokeAt(strokesRef.current, x * width, y * height, radius, width, height);
    if (index < 0) return;
    // Later samples in the same event must not hit the index React has not re-rendered away yet.
    strokesRef.current = strokesRef.current.filter((_, strokeIndex) => strokeIndex !== index);
    drawing.onErase(index);
  };

  const clearLive = () => {
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = 0;
    if (canvasRef.current) paintStrokes(canvasRef.current, [], page, fullPage, pixelScale);
  };

  // One repaint per display frame, however many pointer events arrived in it.
  const scheduleLivePaint = () => {
    if (liveFrame.current) return;
    liveFrame.current = requestAnimationFrame(() => {
      liveFrame.current = 0;
      const stroke = active.current;
      const { tool, ...style } = useAnnotationToolStore.getState();
      if (!stroke || !canvasRef.current || tool === 'eraser') return;
      const points = [...stroke.points, ...stroke.predicted];
      paintStrokes(canvasRef.current, [{ tool, points, ...strokeStyleFor(tool, style) }], page, fullPage, pixelScale);
    });
  };

  const finishStroke = () => {
    const stroke = active.current;
    active.current = null;
    clearLive();
    const { tool, ...style } = useAnnotationToolStore.getState();
    if (!stroke || tool === 'eraser' || stroke.points.length === 0) return;
    drawing.onStroke({ tool, points: stroke.points, ...strokeStyleFor(tool, style) });
  };

  const abandonStroke = () => {
    active.current = null;
    clearLive();
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (active.current || !claimDrawingPointer(event.nativeEvent, abandonStroke)) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = toPoint(event, bounds);
    active.current = { pointerId: event.pointerId, points: [point], bounds, predicted: [] };
    if (useAnnotationToolStore.getState().tool === 'eraser') eraseAt(point);
    else scheduleLivePaint();
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const stroke = active.current;
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    event.stopPropagation();
    // Coalesced events recover the full stylus sample rate (often 240Hz) lost to frame batching.
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const isErasing = useAnnotationToolStore.getState().tool === 'eraser';
    for (const sample of samples) {
      const point = toPoint(sample, stroke.bounds);
      if (isErasing) eraseAt(point);
      else if (stroke.points.length < MAX_POINTS_PER_STROKE) stroke.points.push(point);
    }
    if (isErasing) return;
    stroke.predicted = (event.nativeEvent.getPredictedEvents?.() ?? []).map(sample => toPoint(sample, stroke.bounds));
    scheduleLivePaint();
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (active.current?.pointerId !== event.pointerId) return;
    event.stopPropagation();
    finishStroke();
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={cn('absolute inset-0 cursor-crosshair touch-none', PAGE_BLEND_STYLE)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
