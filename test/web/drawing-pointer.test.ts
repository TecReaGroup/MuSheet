import '../support/browser-global';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { useAnnotationToolStore } from '../../src/feature/annotation/annotation-tool-store';
import { claimDrawingPointer, isPointerReservedForDrawing } from '../../src/feature/annotation/drawing-pointer-arbiter';

type PointerType = 'pen' | 'mouse' | 'touch';

const PRIMARY_BUTTON = 0;
const SECONDARY_BUTTON = 2;

// The arbiter keeps module-wide state, so every test lifts what it pressed and uses its own pointer ids.
let nextPointerId = 1;

function pointerEvent(type: string, pointerId: number, pointerType: PointerType, button: number) {
  const event = new Event(type);
  Object.defineProperties(event, { pointerId: { value: pointerId }, pointerType: { value: pointerType }, button: { value: button } });
  return event as PointerEvent;
}

/** A pointer going down, as the window's capture listener sees it before any surface does. */
function press(pointerType: PointerType, button = PRIMARY_BUTTON) {
  const event = pointerEvent('pointerdown', nextPointerId++, pointerType, button);
  window.dispatchEvent(event);
  return event;
}

/** A pointer landing on a drawing surface, which then asks whether it may draw. */
function pressOnSurface(pointerType: PointerType, onRevoke = () => {}, button = PRIMARY_BUTTON) {
  const event = press(pointerType, button);
  return { pointerId: event.pointerId, isGranted: claimDrawingPointer(event, onRevoke) };
}

function lift(pointerId: number, pointerType: PointerType) {
  window.dispatchEvent(pointerEvent('pointerup', pointerId, pointerType, PRIMARY_BUTTON));
}

/** Lets the arbiter's deferred cleanup after a pointerup run. */
function afterPointerUpHandled() {
  return new Promise(resolve => setTimeout(resolve));
}

beforeEach(() => useAnnotationToolStore.getState().update({ fingerDraws: true }));

test('a pen and the primary mouse button draw; other mouse buttons do not', async () => {
  const pen = pressOnSurface('pen');
  const mouse = pressOnSurface('mouse');
  const rightClick = pressOnSurface('mouse', () => {}, SECONDARY_BUTTON);
  assert.equal(pen.isGranted, true);
  assert.equal(mouse.isGranted, true);
  assert.equal(rightClick.isGranted, false);
  lift(pen.pointerId, 'pen');
  lift(mouse.pointerId, 'mouse');
  lift(rightClick.pointerId, 'mouse');
  await afterPointerUpHandled();
});

test('a finger draws only while finger drawing is on', async () => {
  useAnnotationToolStore.getState().update({ fingerDraws: false });
  const off = pressOnSurface('touch');
  assert.equal(off.isGranted, false);
  assert.equal(isPointerReservedForDrawing(off.pointerId), false);
  lift(off.pointerId, 'touch');

  useAnnotationToolStore.getState().update({ fingerDraws: true });
  const on = pressOnSurface('touch');
  assert.equal(on.isGranted, true);
  assert.equal(isPointerReservedForDrawing(on.pointerId), true);
  lift(on.pointerId, 'touch');
  await afterPointerUpHandled();
});

// The second finger of a pinch can land outside any surface, so only the window listener sees it.
test('a second touch revokes the finger stroke and hands both fingers to zoom and pan', async () => {
  let revokeCount = 0;
  const first = pressOnSurface('touch', () => { revokeCount += 1; });
  assert.equal(first.isGranted, true);
  const second = press('touch');
  assert.equal(revokeCount, 1);
  assert.equal(isPointerReservedForDrawing(first.pointerId), false);
  assert.equal(isPointerReservedForDrawing(second.pointerId), false);
  lift(first.pointerId, 'touch');
  lift(second.pointerId, 'touch');
  await afterPointerUpHandled();
  assert.equal(revokeCount, 1);
});

test('after a pinch, no finger draws until every touch has lifted', async () => {
  const first = pressOnSurface('touch');
  const second = press('touch');
  lift(second.pointerId, 'touch');
  const whileFirstIsDown = pressOnSurface('touch');
  assert.equal(whileFirstIsDown.isGranted, false);
  lift(whileFirstIsDown.pointerId, 'touch');
  lift(first.pointerId, 'touch');
  await afterPointerUpHandled();

  const afterAllLifted = pressOnSurface('touch');
  assert.equal(afterAllLifted.isGranted, true);
  lift(afterAllLifted.pointerId, 'touch');
  await afterPointerUpHandled();
});

test('while a pen writes, a resting palm belongs to drawing rather than to zoom and pan', async () => {
  const pen = pressOnSurface('pen');
  const palm = press('touch');
  assert.equal(isPointerReservedForDrawing(palm.pointerId), true);
  lift(pen.pointerId, 'pen');
  await afterPointerUpHandled();
  assert.equal(isPointerReservedForDrawing(palm.pointerId), false);
  lift(palm.pointerId, 'touch');
  await afterPointerUpHandled();
});

// In a spread the palm can rest on the other page's surface, which has no stroke of its own to refuse it.
test('while a pen writes, a palm landing on another surface does not draw', async () => {
  const pen = pressOnSurface('pen');
  const palm = pressOnSurface('touch');
  assert.equal(palm.isGranted, false);
  lift(palm.pointerId, 'touch');
  lift(pen.pointerId, 'pen');
  await afterPointerUpHandled();
});

// The viewer gesture still asks about the pointer while handling the same pointerup.
test('a lifted pen stays reserved until its pointerup has been handled', async () => {
  const pen = pressOnSurface('pen');
  lift(pen.pointerId, 'pen');
  assert.equal(isPointerReservedForDrawing(pen.pointerId), true);
  await afterPointerUpHandled();
  assert.equal(isPointerReservedForDrawing(pen.pointerId), false);
});
