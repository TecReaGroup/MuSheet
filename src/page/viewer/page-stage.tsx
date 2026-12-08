import type { Stroke } from '@contract/api';
import type { DrawingHandlers } from '@/feature/annotation/annotation-layer';
import type { LoadedPdf } from '@/feature/pdf-render/pdf-document-cache';
import { fitInto, type ViewLayout } from '@/feature/page-turn/view-position';
import type { ElementSize } from '@/shared/lib/use-element-size';
import { PageView } from './page-view';

// Breathing room so the page edge never touches the screen edge.
const STAGE_MARGIN_PX = 8;

interface PageStageProps {
  pdf: LoadedPdf;
  layout: ViewLayout;
  page: number;
  box: ElementSize;
  /** Receives the live pinch stretch, written outside React. */
  contentRef: (element: HTMLElement | null) => void;
  /** Zoom the content is laid out at; the live gesture transform scales relative to it. */
  layoutScale: number;
  strokesFor: (page: number) => Stroke[] | undefined;
  drawingFor: (page: number) => DrawingHandlers | undefined;
}

export function PageStage({ pdf, layout, page, box, contentRef, layoutScale, strokesFor, drawingFor }: PageStageProps) {
  const margin = STAGE_MARGIN_PX * layoutScale;
  const area = { width: Math.max(0, box.width * layoutScale - margin * 2), height: Math.max(0, box.height * layoutScale - margin * 2) };
  const pageCount = pdf.pageSizes.length;

  // Slots are keyed by position, not page number, so a turn repaints the same canvas
  // (old page stays visible until the new bitmap is ready) instead of mounting a blank one.
  const renderPage = (slotKey: string, pageNumber: number, slot: ElementSize) => {
    const fitted = fitInto(pdf.pageSizes[pageNumber - 1]!, slot);
    return (
      <PageView
        key={slotKey}
        pdf={pdf}
        pageNumber={pageNumber}
        width={fitted.width}
        height={fitted.height}
        strokes={strokesFor(pageNumber)}
        drawing={drawingFor(pageNumber)}
      />
    );
  };

  const spreadSlot = { width: area.width / 2, height: area.height };
  const content = layout === 'spread'
    ? (
      <div className="flex items-center justify-center">
        {renderPage('left', page, spreadSlot)}
        {page + 1 <= pageCount && renderPage('right', page + 1, spreadSlot)}
      </div>
    )
    : renderPage('single', page, area);

  return (
    <div
      ref={contentRef}
      className="absolute left-0 top-0 origin-top-left will-change-transform"
      style={{ width: box.width * layoutScale, height: box.height * layoutScale }}
    >
      {/* Dark theme inverts the score (see --reader-invert).
          Filter sits inside the transformed layer so a pinch only moves pixels, never re-filters them. */}
      <div className="flex size-full items-center justify-center dark:invert-(--reader-invert) dark:hue-rotate-180">
        {content}
      </div>
    </div>
  );
}
