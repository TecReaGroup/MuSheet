import { fitInto, type ViewLayout } from '@/feature/page-turn/view-position';
import type { Rect, Size } from '@/shared/lib/geometry';

// Breathing room so the page edge never touches the screen edge.
const STAGE_MARGIN_X_PX = 8;
const STAGE_MARGIN_Y_PX = 24;
// Gap between neighbouring slots on the page track, seen while a page is dragged.
const SLOT_GAP_PX = 24;

export interface PagePlacement extends Rect {
  pageNumber: number;
}

/** One screenful: the page, or the two pages of a spread, placed on the stage at 1×. */
export interface SlotLayout {
  pages: PagePlacement[];
  /** The box around all of the slot's pages; zoom and pan are bounded to it. */
  bounds: Rect;
}

/** Lays out the slot that starts at `firstPage`, centred in the stage; a spread puts its two pages edge to edge. */
export function layoutSlot(pageSizes: Size[], layout: ViewLayout, firstPage: number, stage: Size): SlotLayout {
  const area = { width: Math.max(0, stage.width - STAGE_MARGIN_X_PX * 2), height: Math.max(0, stage.height - STAGE_MARGIN_Y_PX * 2) };
  const pageNumbers = layout === 'spread' && firstPage + 1 <= pageSizes.length ? [firstPage, firstPage + 1] : [firstPage];
  const cell = layout === 'spread' ? { width: area.width / 2, height: area.height } : area;
  const sizes = pageNumbers.map(pageNumber => fitInto(pageSizes[pageNumber - 1]!, cell));
  const totalWidth = sizes.reduce((sum, size) => sum + size.width, 0);
  const maxHeight = Math.max(...sizes.map(size => size.height));

  let x = (stage.width - totalWidth) / 2;
  const pages = sizes.map((size, index) => {
    const placement = { pageNumber: pageNumbers[index]!, x, y: (stage.height - size.height) / 2, ...size };
    x += size.width;
    return placement;
  });
  return { pages, bounds: { x: pages[0]!.x, y: (stage.height - maxHeight) / 2, width: totalWidth, height: maxHeight } };
}

/** How far apart neighbouring slots sit on the page track. */
export function slotPitch(stage: Size) {
  return stage.width + SLOT_GAP_PX;
}
