import { fitInto, type ViewLayout } from '@/feature/page-turn/view-position';
import type { Rect, Size } from '@/shared/lib/geometry';

// Breathing room so the page edge never touches the screen edge.
const STAGE_MARGIN_X_PX = 8;
const STAGE_MARGIN_Y_PX = 24;
// Gap between neighbouring slots on the page track, seen while a page is dragged.
const SLOT_GAP_PX = 24;
// Gutter between the two pages of a spread.
const SPREAD_GUTTER_PX = 12;

/**
 * Rounds to the device pixel grid. A page at a fractional position or size maps its canvases onto the screen
 * off-grid, and the compositor resamples every layer, softening ink and score edges by up to a device pixel.
 * Snapped, each canvas pixel lands on exactly one screen pixel at 1×: sharper at no cost. Rejected: rendering
 * strokes above device resolution, which a downscaling compositor softens again, at 2-4× the memory.
 */
function snapToDevicePixel(cssPixels: number, round: (value: number) => number = Math.round) {
  const devicePixelRatio = window.devicePixelRatio || 1;
  return round(cssPixels * devicePixelRatio) / devicePixelRatio;
}

export interface PagePlacement extends Rect {
  pageNumber: number;
}

/** One screenful: the page, or the two pages of a spread, placed on the stage at 1×. */
export interface SlotLayout {
  pages: PagePlacement[];
  /** The box around all of the slot's pages; zoom and pan are bounded to it. */
  bounds: Rect;
}

/** Lays out the slot that starts at `firstPage`, centred in the stage; a spread separates its two pages by a gutter. */
export function layoutSlot(pageSizes: Size[], layout: ViewLayout, firstPage: number, stage: Size): SlotLayout {
  const area = { width: Math.max(0, stage.width - STAGE_MARGIN_X_PX * 2), height: Math.max(0, stage.height - STAGE_MARGIN_Y_PX * 2) };
  const pageNumbers = layout === 'spread' && firstPage + 1 <= pageSizes.length ? [firstPage, firstPage + 1] : [firstPage];
  // Shrinks with a stage too narrow to hold it, so the spread never outgrows the stage.
  const spreadGutter = Math.min(SPREAD_GUTTER_PX, area.width);
  const gutter = pageNumbers.length === 2 ? spreadGutter : 0;
  const cell = layout === 'spread' ? { width: (area.width - spreadGutter) / 2, height: area.height } : area;
  // Floored, so a snapped page never outgrows its cell.
  const sizes = pageNumbers.map(pageNumber => {
    const fitted = fitInto(pageSizes[pageNumber - 1]!, cell);
    return { width: snapToDevicePixel(fitted.width, Math.floor), height: snapToDevicePixel(fitted.height, Math.floor) };
  });
  const totalWidth = sizes.reduce((sum, size) => sum + size.width, 0) + gutter;
  const maxHeight = Math.max(...sizes.map(size => size.height));

  let x = snapToDevicePixel((stage.width - totalWidth) / 2);
  const pages = sizes.map((size, index) => {
    const placement = { pageNumber: pageNumbers[index]!, x, y: snapToDevicePixel((stage.height - size.height) / 2), ...size };
    x += size.width + gutter;
    return placement;
  });
  return { pages, bounds: { x: pages[0]!.x, y: snapToDevicePixel((stage.height - maxHeight) / 2), width: totalWidth, height: maxHeight } };
}

/** How far apart neighbouring slots sit on the page track. */
export function slotPitch(stage: Size) {
  return stage.width + SLOT_GAP_PX;
}
