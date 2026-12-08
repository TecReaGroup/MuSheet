import type { Stroke } from '@contract/api';
import { useLayoutEffect, useRef } from 'react';
import { cn } from '@/shared/lib/class-name';
import type { Rect, Size } from '@/shared/lib/geometry';
import { paintStrokes } from './stroke-render';

// Every stroke canvas must blend with the page identically, or a stroke changes colour on release or under zoom.
export const PAGE_BLEND_STYLE = 'mix-blend-multiply dark:mix-blend-normal';

interface StrokeCanvasProps {
  strokes: Stroke[];
  page: Size;
  /** The part of the page this canvas covers, in page CSS pixels. */
  region: Rect;
  pixelScale: number;
}

/** Committed strokes over one region of a page: the whole page, or the zoomed-in detail. */
export function StrokeCanvas({ strokes, page, region, pixelScale }: StrokeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width: pageWidth, height: pageHeight } = page;
  const { x, y, width, height } = region;

  // Layout effect: strokes must land in the same frame as the PDF bitmap they belong to.
  useLayoutEffect(() => {
    paintStrokes(canvasRef.current!, strokes, { width: pageWidth, height: pageHeight }, { x, y, width, height }, pixelScale);
  }, [strokes, pageWidth, pageHeight, x, y, width, height, pixelScale]);

  return (
    <canvas
      ref={canvasRef}
      style={{ left: x, top: y, width, height }}
      className={cn('pointer-events-none absolute', PAGE_BLEND_STYLE)}
    />
  );
}
