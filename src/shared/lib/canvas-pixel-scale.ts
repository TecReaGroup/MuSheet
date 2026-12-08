// iOS Safari silently renders blank canvases above ~16.7M pixels.
const MAX_CANVAS_PIXELS = 16_777_216;

/** Backing-store pixels per CSS pixel for a canvas shown at `cssWidth`×`cssHeight`. */
export function canvasPixelScale(cssWidth: number, cssHeight: number) {
  const maxScale = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, cssWidth * cssHeight));
  return Math.min(window.devicePixelRatio || 1, maxScale);
}

/** Backing-store pixels per CSS pixel for a canvas laid out at `cssWidth`×`cssHeight` and shown magnified `zoom` times. */
export function zoomedPixelScale(cssWidth: number, cssHeight: number, zoom: number) {
  return canvasPixelScale(cssWidth * zoom, cssHeight * zoom) * zoom;
}
