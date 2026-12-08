import type { Stroke } from '@contract/api';
import type { DrawingHandlers } from '@/feature/annotation/drawing-surface';
import type { LoadedPdf } from '@/feature/pdf-render/pdf-document-cache';
import { isZoomed, type Camera } from '@/feature/viewer-gesture/camera';
import { intersectRect, type Rect, type Size } from '@/shared/lib/geometry';
import { PageView, type PageDetail } from './page-view';
import { slotPitch, type PagePlacement, type SlotLayout } from './stage-layout';

// Detail renders a little beyond the screen, so a small pan after settling is already sharp.
const DETAIL_OVERSCAN_RATIO = 0.1;

export interface StageSlot {
  /** Position on the track: -1 previous, 0 current, 1 next. */
  offset: -1 | 0 | 1;
  layout: SlotLayout;
}

interface PageStageProps {
  pdf: LoadedPdf;
  slots: StageSlot[];
  stage: Size;
  /** The settled camera; sharp detail is rendered for what it shows. */
  camera: Camera;
  /** Receive the live zoom and track transforms, written outside React. */
  cameraRef: (element: HTMLElement | null) => void;
  trackRef: (element: HTMLElement | null) => void;
  strokesFor: (page: number) => Stroke[] | undefined;
  drawingFor: (page: number) => DrawingHandlers | undefined;
}

/** The part of `page` the camera shows (plus overscan), in page-local CSS pixels, snapped to whole pixels. */
function visibleRegion(page: PagePlacement, camera: Camera, stage: Size): Rect | null {
  const overscanX = (stage.width / camera.scale) * DETAIL_OVERSCAN_RATIO;
  const overscanY = (stage.height / camera.scale) * DETAIL_OVERSCAN_RATIO;
  const onScreen = {
    x: -camera.x / camera.scale - overscanX,
    y: -camera.y / camera.scale - overscanY,
    width: stage.width / camera.scale + overscanX * 2,
    height: stage.height / camera.scale + overscanY * 2,
  };
  const visible = intersectRect(onScreen, page);
  if (!visible) return null;
  const left = Math.max(0, Math.floor(visible.x - page.x));
  const top = Math.max(0, Math.floor(visible.y - page.y));
  const right = Math.min(page.width, Math.ceil(visible.x + visible.width - page.x));
  const bottom = Math.min(page.height, Math.ceil(visible.y + visible.height - page.y));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Camera (zoom and pan) around a track of up to three slots, so the neighbouring pages are already
 * painted when a drag slides them in. Slots are keyed by their first page, so after a turn the slide-in
 * slot simply becomes the current one: same canvases, nothing repaints.
 */
export function PageStage({ pdf, slots, stage, camera, cameraRef, trackRef, strokesFor, drawingFor }: PageStageProps) {
  const pitch = slotPitch(stage);
  const detailFor = (page: PagePlacement): PageDetail | undefined => {
    if (!isZoomed(camera)) return undefined;
    const region = visibleRegion(page, camera, stage);
    return region ? { region, zoom: camera.scale } : undefined;
  };

  return (
    <div
      ref={cameraRef}
      className="absolute left-0 top-0 origin-top-left will-change-transform"
      style={{ width: stage.width, height: stage.height }}
    >
      <div ref={trackRef} className="absolute inset-0 will-change-transform">
        {slots.map(({ offset, layout }) => (
          // Dark theme inverts the score (see --reader-invert).
          // Filter sits inside the transformed layers so a gesture only moves pixels, never re-filters them.
          <div
            key={layout.pages[0]!.pageNumber}
            className="absolute inset-0 dark:invert-(--reader-invert) dark:hue-rotate-180"
            style={{ transform: `translateX(${offset * pitch}px)` }}
          >
            {layout.pages.map(page => (
              <PageView
                key={page.pageNumber}
                pdf={pdf}
                placement={page}
                strokes={strokesFor(page.pageNumber)}
                drawing={offset === 0 ? drawingFor(page.pageNumber) : undefined}
                detail={offset === 0 ? detailFor(page) : undefined}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
