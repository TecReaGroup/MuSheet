import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Rect } from '@/shared/lib/geometry';
import { log, serializeError } from '@/shared/lib/logger';
import { renderPageRegion } from '@/shared/lib/pdfjs';
import type { LoadedPdf } from './pdf-document-cache';

interface PdfPageRegionProps {
  pdf: LoadedPdf;
  pageNumber: number;
  /** CSS width the whole page is laid out at. */
  pageWidth: number;
  /** The part of the page to render, in page CSS pixels. */
  region: Rect;
  pixelScale: number;
  /** Called synchronously once a render lands, so overlays can switch to the same region in the same frame. */
  onPaint: (region: Rect, pixelScale: number) => void;
}

/**
 * A sharp, opaque render of part of a page, stacked over the page's fit-to-screen bitmap while zoomed in.
 * The previous render stays in place until the next one is ready, so settling a pan never flashes blurry.
 */
export function PdfPageRegion({ pdf, pageNumber, pageWidth, region, pixelScale, onPaint }: PdfPageRegionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { x, y, width, height } = region;

  useEffect(() => {
    const abort = new AbortController();
    renderPageRegion(pdf.proxy, pageNumber, pageWidth, { x, y, width, height }, pixelScale, abort.signal)
      .then(rendered => {
        const canvas = canvasRef.current;
        if (abort.signal.aborted || !canvas) return;
        canvas.width = rendered.width;
        canvas.height = rendered.height;
        canvas.getContext('2d')!.drawImage(rendered, 0, 0);
        rendered.width = 0;
        rendered.height = 0;
        // Position moves with the pixels, never ahead of them.
        Object.assign(canvas.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
        flushSync(() => onPaint({ x, y, width, height }, pixelScale));
      })
      .catch(error => {
        if (!abort.signal.aborted) log('error', 'PdfRender', 'Rendering page detail failed', { pageNumber, ...serializeError(error) });
      });
    return () => abort.abort();
  }, [pdf, pageNumber, pageWidth, x, y, width, height, pixelScale, onPaint]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute left-0 top-0 size-0" />;
}
