import type { AnnotationTool, Stroke } from '@contract/api';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { cn } from '@/shared/lib/class-name';
import type { Rect, Size } from '@/shared/lib/geometry';
import { paintAddedStroke, paintStrokes } from './stroke-render';

/*
 * Pen ink is opaque and sits on the page as is; only the highlighter multiplies, so the notes under it stay black.
 * Rejected: one multiplied layer for everything. Safari composites a blend-mode canvas under a transformed
 * ancestor (the viewer's camera) softer than the PDF beside it, so pen strokes looked lower resolution than the
 * score; a blend layer also costs every page an extra offscreen pass on each frame.
 * Every canvas of a tool must use its style, or a stroke changes colour on release or under zoom.
 */
export const INK_BLEND_STYLE: Record<AnnotationTool, string> = {
  pen: '',
  highlighter: 'mix-blend-multiply dark:mix-blend-normal',
};

interface StrokeCanvasProps {
  strokes: Stroke[];
  page: Size;
  /** The part of the page this canvas covers, in page CSS pixels. */
  region: Rect;
  pixelScale: number;
  className?: string;
}

interface PaintedLayer {
  strokes: Stroke[];
  /** Page size, region and resolution the canvas was painted at. */
  layout: string;
}

/** Whether `next` is `previous` with exactly one stroke added at the end (the common case: a stroke just drawn). */
function isOneStrokeAdded(previous: Stroke[], next: Stroke[]) {
  return next.length === previous.length + 1 && previous.every((stroke, index) => next[index] === stroke);
}

function StrokeCanvas({ strokes, page, region, pixelScale, className }: StrokeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painted = useRef<PaintedLayer | null>(null);
  const { width: pageWidth, height: pageHeight } = page;
  const { x, y, width, height } = region;

  // Layout effect: strokes must land in the same frame as the PDF bitmap they belong to.
  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const pageSize = { width: pageWidth, height: pageHeight };
    const regionRect = { x, y, width, height };
    const layout = `${pageWidth}x${pageHeight}:${x},${y},${width}x${height}@${pixelScale}`;
    // A stroke just drawn lands on top of the others, so painting only it matches a full repaint, which on a
    // heavily marked page cost a visible hitch on release. Erase, undo and sync still repaint everything.
    const previous = painted.current;
    if (previous?.layout === layout && isOneStrokeAdded(previous.strokes, strokes)) paintAddedStroke(canvas, strokes.at(-1)!, pageSize, regionRect, pixelScale);
    else paintStrokes(canvas, strokes, pageSize, regionRect, pixelScale);
    painted.current = { strokes, layout };
  }, [strokes, pageWidth, pageHeight, x, y, width, height, pixelScale]);

  return (
    <canvas
      ref={canvasRef}
      style={{ left: x, top: y, width, height }}
      className={cn('pointer-events-none absolute', className)}
    />
  );
}

type StrokeLayersProps = Omit<StrokeCanvasProps, 'className'>;

/**
 * Committed strokes over one region of a page (the whole page, or the zoomed-in detail): highlighter beneath, pen
 * on top, as in GoodNotes and Notability. A tool with no strokes gets no canvas: an empty one still holds a bitmap.
 */
export function StrokeLayers({ strokes, ...canvas }: StrokeLayersProps) {
  // Memoised so each layer keeps its array while the page's strokes do, which the one-stroke-added path relies on.
  const highlighterStrokes = useMemo(() => strokes.filter(stroke => stroke.tool === 'highlighter'), [strokes]);
  const penStrokes = useMemo(() => strokes.filter(stroke => stroke.tool === 'pen'), [strokes]);
  return (
    <>
      {highlighterStrokes.length > 0 && <StrokeCanvas strokes={highlighterStrokes} className={INK_BLEND_STYLE.highlighter} {...canvas} />}
      {penStrokes.length > 0 && <StrokeCanvas strokes={penStrokes} className={INK_BLEND_STYLE.pen} {...canvas} />}
    </>
  );
}
