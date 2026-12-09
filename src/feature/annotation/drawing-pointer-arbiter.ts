import { useAnnotationToolStore } from './annotation-tool-store';

/**
 * Decides which pointers may draw, for all drawing surfaces at once. It has to be global:
 * the second finger of a pinch can land on the other page of a spread, or on no surface at all,
 * and either way the first finger's stroke must be abandoned (same rule as Excalidraw / tldraw).
 *
 * Rules:
 * - Stylus and mouse always draw.
 * - Fingers draw only when the user turned finger drawing on, and only while a single touch is down.
 * - A second touch revokes the finger stroke; no finger draws again until every touch has lifted.
 * - While a pen draws, every touch is a resting palm and is reserved too.
 */

let isMultiTouch = false;
const touchesDown = new Set<number>();
/** Pointers drawing a stroke right now, with their pointer type. */
const drawingPointers = new Map<number, string>();
let fingerStroke: { pointerId: number; revoke: () => void } | null = null;

// Capture phase on window: runs before any surface's or the stage's handler, wherever the touch lands.
window.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  touchesDown.add(event.pointerId);
  if (touchesDown.size < 2) return;
  isMultiTouch = true;
  if (!fingerStroke) return;
  drawingPointers.delete(fingerStroke.pointerId);
  fingerStroke.revoke();
  fingerStroke = null;
}, { capture: true });

const forgetPointer = (event: PointerEvent) => {
  // Deferred past this event's dispatch: the viewer gesture still asks about the pointer while handling this pointerup.
  window.setTimeout(() => drawingPointers.delete(event.pointerId));
  if (event.pointerType !== 'touch') return;
  touchesDown.delete(event.pointerId);
  if (touchesDown.size > 0) return;
  isMultiTouch = false;
  fingerStroke = null;
};
window.addEventListener('pointerup', forgetPointer, { capture: true });
window.addEventListener('pointercancel', forgetPointer, { capture: true });

/**
 * Whether the pointer that just went down may draw. A granted finger keeps the stroke only until
 * another touch arrives; then `onRevoke` runs and the surface must drop the stroke.
 */
export function claimDrawingPointer(event: PointerEvent, onRevoke: () => void): boolean {
  const isFingerFree = useAnnotationToolStore.getState().fingerDraws && !isMultiTouch && !isPenDrawing();
  const isGranted = event.pointerType === 'pen'
    || (event.pointerType === 'touch' ? isFingerFree : event.button === 0);
  if (!isGranted) return false;
  drawingPointers.set(event.pointerId, event.pointerType);
  if (event.pointerType === 'touch') fingerStroke = { pointerId: event.pointerId, revoke: onRevoke };
  return true;
}

function isPenDrawing() {
  return [...drawingPointers.values()].includes('pen');
}

/** Whether the pointer belongs to drawing (its own stroke, or a palm under a writing pen), not to zoom and pan. */
export function isPointerReservedForDrawing(pointerId: number) {
  if (drawingPointers.has(pointerId)) return true;
  return touchesDown.has(pointerId) && isPenDrawing();
}
