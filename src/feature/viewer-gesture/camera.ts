import { clamp, type Rect, type Size } from '@/shared/lib/geometry';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
// Settling within this of 1× snaps to "not zoomed", which brings swipe-to-turn back.
const ZOOM_SNAP = 1.05;
// iOS scroll-view constant: how stiffly an edge resists being dragged past.
const RUBBER_BAND_COEFFICIENT = 0.55;
// A pinch past the zoom limits can stretch at most this factor further.
const SCALE_STRETCH = Math.log(1.6);

/** Zoom plus pan: a stage point `p` (laid out at 1×) shows on screen at `(x + p.x * scale, y + p.y * scale)`. */
export interface Camera {
  scale: number;
  x: number;
  y: number;
}

export interface Range {
  min: number;
  max: number;
}

export interface Point {
  x: number;
  y: number;
}

export const IDENTITY_CAMERA: Camera = { scale: 1, x: 0, y: 0 };

/** Offsets one axis may take: content that fits is centred, larger content may not bring an edge inside the viewport. */
function axisRange(scale: number, contentStart: number, contentSize: number, viewportSize: number): Range {
  const scaledSize = contentSize * scale;
  if (scaledSize <= viewportSize) {
    const centred = (viewportSize - scaledSize) / 2 - contentStart * scale;
    return { min: centred, max: centred };
  }
  return { min: viewportSize - (contentStart + contentSize) * scale, max: -contentStart * scale };
}

export function panRange(scale: number, content: Rect, viewport: Size) {
  return {
    x: axisRange(scale, content.x, content.width, viewport.width),
    y: axisRange(scale, content.y, content.height, viewport.height),
  };
}

export function clampToRange(value: number, range: Range) {
  return clamp(value, range.min, range.max);
}

function stretch(overflow: number, dimension: number) {
  return (1 - 1 / ((overflow * RUBBER_BAND_COEFFICIENT) / dimension + 1)) * dimension;
}

function unstretch(stretched: number, dimension: number) {
  const ratio = Math.min(stretched / dimension, 0.99);
  return (dimension / RUBBER_BAND_COEFFICIENT) * (1 / (1 - ratio) - 1);
}

/** `value` with whatever lies past `range` replaced by rubber-band resistance, never more than `dimension` beyond it. */
export function rubberBand(value: number, range: Range, dimension: number) {
  if (value < range.min) return range.min - stretch(range.min - value, dimension);
  if (value > range.max) return range.max + stretch(value - range.max, dimension);
  return value;
}

/**
 * Moves a possibly stretched value by a finger delta. Working on the unstretched value keeps the resistance
 * continuous, even when the finger grabs content that is still bouncing back from an edge.
 */
export function dragRubberBand(value: number, delta: number, range: Range, dimension: number) {
  let raw = value;
  if (value < range.min) raw = range.min - unstretch(range.min - value, dimension);
  else if (value > range.max) raw = range.max + unstretch(value - range.max, dimension);
  return rubberBand(raw + delta, range, dimension);
}

/** Zoom with resistance past the limits, applied in log space so zooming in and out stretch alike. */
export function rubberBandScale(scale: number) {
  if (scale > MAX_ZOOM) return MAX_ZOOM * Math.exp(stretch(Math.log(scale / MAX_ZOOM), SCALE_STRETCH));
  if (scale < MIN_ZOOM) return MIN_ZOOM * Math.exp(-stretch(Math.log(MIN_ZOOM / scale), SCALE_STRETCH));
  return scale;
}

/** The camera at `scale` that keeps the stage point under the screen point `focal` in place. */
export function zoomAround(camera: Camera, scale: number, focal: Point): Camera {
  const ratio = scale / camera.scale;
  return { scale, x: focal.x - (focal.x - camera.x) * ratio, y: focal.y - (focal.y - camera.y) * ratio };
}

export function clampCamera(camera: Camera, content: Rect, viewport: Size): Camera {
  const range = panRange(camera.scale, content, viewport);
  return { scale: camera.scale, x: clampToRange(camera.x, range.x), y: clampToRange(camera.y, range.y) };
}

/** Where a released camera comes to rest: zoom within limits (or back to 1× when nearly there), edges within bounds. */
export function restingCamera(camera: Camera, focal: Point, content: Rect, viewport: Size): Camera {
  const limited = clamp(camera.scale, MIN_ZOOM, MAX_ZOOM);
  const scale = limited < ZOOM_SNAP ? 1 : limited;
  return clampCamera(zoomAround(camera, scale, focal), content, viewport);
}

export function isZoomed(camera: Camera) {
  return camera.scale > 1.001;
}

export function isSameCamera(a: Camera, b: Camera) {
  return Math.abs(a.scale - b.scale) < 1e-4 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}
