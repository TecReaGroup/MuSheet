import type { Stroke } from '@contract/api';
import { useState } from 'react';
import { AnnotationLayer, type DrawingHandlers } from '@/feature/annotation/annotation-layer';
import { PdfPage } from '@/feature/pdf-render/pdf-page';
import type { LoadedPdf } from '@/feature/pdf-render/pdf-document-cache';
import { cn } from '@/shared/lib/class-name';

const NO_STROKES: Stroke[] = [];

interface PageViewProps {
  pdf: LoadedPdf;
  pageNumber: number;
  width: number;
  height: number;
  zoom: number;
  /** Undefined while annotations are still loading; the sheet stays hidden until they arrive. */
  strokes?: Stroke[];
  drawing?: DrawingHandlers;
}

/**
 * One sheet: the rendered PDF page with its annotation layer stacked exactly on top.
 * Both layers always show the same page, so marks never sit on the wrong bitmap mid-turn.
 */
export function PageView({ pdf, pageNumber, width, height, zoom, strokes, drawing }: PageViewProps) {
  const [paintedPage, setPaintedPage] = useState<number | null>(null);
  const isBitmapCurrent = paintedPage === pageNumber;
  // Fade in once, with both layers ready; later turns swap in place.
  const isRevealed = paintedPage !== null && strokes !== undefined;

  return (
    <div
      className={cn(
        'relative shrink-0 shadow-[0_0_0_1px_rgb(0_0_0/0.04),0_2px_12px_rgb(0_0_0/0.08)] transition-opacity duration-200',
        isRevealed ? 'opacity-100' : 'opacity-0',
      )}
      style={{ width, height }}
    >
      <PdfPage pdf={pdf} pageNumber={pageNumber} width={width} height={height} zoom={zoom} onPaint={setPaintedPage} />
      {strokes && (
        <AnnotationLayer
          strokes={isBitmapCurrent ? strokes : NO_STROKES}
          width={width}
          height={height}
          zoom={zoom}
          drawing={isBitmapCurrent ? drawing : undefined}
        />
      )}
    </div>
  );
}
