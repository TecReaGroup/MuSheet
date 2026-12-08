import { useAnnotationToolStore } from './annotation-tool-store';

/**
 * Decides which pointers may draw, for all annotation layers at once. It has to be global:
 * the second finger of a pinch can land on the other page of a spread, or on no layer at all,
 * and either way the first finger's stroke must be abandoned (same rule as Excalidraw / tldraw).
 *
 * Rules:
 * - Stylus and mouse always draw.
 * - Fingers draw only when the user turned finger drawing on, and only while a single touch is down.
 * - A second touch revokes the finger stroke; no finger draws again until every touch has lifted.
 */

let isMultiTouch = false;
const touchesDown = new Set<number>();
let revokeFingerStroke: (() => void) | null = null;

// Capture phase on window: runs before any layer's handler, wherever the touch lands.
window.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  touchesDown.add(event.pointerId);
  if (touchesDown.size < 2) return;
  isMultiTouch = true;
  revokeFingerStroke?.();
  revokeFingerStroke = null;
}, { capture: true });

const forgetTouch = (event: PointerEvent) => {
  if (event.pointerType !== 'touch') return;
  touchesDown.delete(event.pointerId);
  if (touchesDown.size > 0) return;
  isMultiTouch = false;
  revokeFingerStroke = null;
};
window.addEventListener('pointerup', forgetTouch, { capture: true });
window.addEventListener('pointercancel', forgetTouch, { capture: true });

/**
 * Whether the pointer that just went down may draw. A granted finger keeps the stroke only until
 * another touch arrives; then `onRevoke` runs and the layer must drop the stroke.
 */
export function claimDrawingPointer(event: PointerEvent, onRevoke: () => void): boolean {
  if (event.pointerType === 'pen') return true;
  if (event.pointerType === 'touch') {
    if (!useAnnotationToolStore.getState().fingerDraws || isMultiTouch) return false;
    revokeFingerStroke = onRevoke;
    return true;
  }
  return event.button === 0;
}
