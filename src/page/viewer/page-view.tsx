import type { Stroke } from '@contract/api';
import { useCallback, useState } from 'react';
import { DrawingSurface, type DrawingHandlers } from '@/feature/annotation/drawing-surface';
import { StrokeCanvas } from '@/feature/annotation/stroke-canvas';
import { PdfPage } from '@/feature/pdf-render/pdf-page';
import { PdfPageRegion } from '@/feature/pdf-render/pdf-page-region';
import type { LoadedPdf } from '@/feature/pdf-render/pdf-document-cache';
import { canvasPixelScale, zoomedPixelScale } from '@/shared/lib/canvas-pixel-scale';
import { cn } from '@/shared/lib/class-name';
import type { Rect } from '@/shared/lib/geometry';
import type { PagePlacement } from './stage-layout';

const NO_STROKES: Stroke[] = [];

/** The part of a zoomed-in page on screen, to render sharp at `zoom`. */
export interface PageDetail {
  region: Rect;
  zoom: number;
}

interface PaintedDetail {
  region: Rect;
  pixelScale: number;
}

interface PageViewProps {
  pdf: LoadedPdf;
  placement: PagePlacement;
  /** Undefined while annotations are still loading; the sheet stays hidden until they arrive. */
  strokes?: Stroke[];
  drawing?: DrawingHandlers;
  detail?: PageDetail;
}

/**
 * One sheet, bottom to top: the fit-to-screen PDF bitmap and its strokes; while zoomed, an opaque sharp render
 * of the visible region and its strokes; while editing, the drawing surface.
 * Every layer always shows the same page, so marks never sit on the wrong bitmap mid-turn.
 */
export function PageView({ pdf, placement, strokes, drawing, detail }: PageViewProps) {
  const { pageNumber, x, y, width, height } = placement;
  const [paintedPage, setPaintedPage] = useState<number | null>(null);
  const [paintedDetail, setPaintedDetail] = useState<PaintedDetail | null>(null);
  const isBitmapCurrent = paintedPage === pageNumber;
  // Fade in once, with both layers ready; later turns swap in place.
  const isRevealed = paintedPage !== null && strokes !== undefined;
  const visibleStrokes = strokes && isBitmapCurrent ? strokes : NO_STROKES;
  const showsDetail = detail !== undefined && isBitmapCurrent;

  // A fresh detail canvas starts empty, so strokes from an earlier zoom must not show over it.
  if (!showsDetail && paintedDetail) setPaintedDetail(null);
  const onDetailPaint = useCallback((region: Rect, pixelScale: number) => setPaintedDetail({ region, pixelScale }), []);

  return (
    <div
      className={cn(
        'absolute shadow-[0_0_0_1px_rgb(0_0_0/0.04),0_2px_12px_rgb(0_0_0/0.08)] transition-opacity duration-200',
        isRevealed ? 'opacity-100' : 'opacity-0',
      )}
      style={{ left: x, top: y, width, height }}
    >
      <PdfPage pdf={pdf} pageNumber={pageNumber} width={width} height={height} onPaint={setPaintedPage} />
      {strokes && (
        <StrokeCanvas strokes={visibleStrokes} page={{ width, height }} region={{ x: 0, y: 0, width, height }} pixelScale={canvasPixelScale(width, height)} />
      )}
      {showsDetail && (
        <PdfPageRegion
          pdf={pdf}
          pageNumber={pageNumber}
          pageWidth={width}
          region={detail.region}
          pixelScale={zoomedPixelScale(detail.region.width, detail.region.height, detail.zoom)}
          onPaint={onDetailPaint}
        />
      )}
      {showsDetail && paintedDetail && visibleStrokes.length > 0 && (
        <StrokeCanvas strokes={visibleStrokes} page={{ width, height }} region={paintedDetail.region} pixelScale={paintedDetail.pixelScale} />
      )}
      {strokes && drawing && isBitmapCurrent && <DrawingSurface strokes={strokes} width={width} height={height} drawing={drawing} />}
    </div>
  );
}
