import '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampCamera, isSameCamera, MAX_ZOOM, MIN_ZOOM, type Camera } from '../../src/feature/viewer-gesture/camera';
import { ViewerGestureEngine, type GestureTarget } from '../../src/feature/viewer-gesture/viewer-gesture-engine';
import { FakeFrameClock } from '../support/fake-frame-clock';
import { seededRandom, testSeeds, type SeededRandom } from '../support/seeded-random';

const STEPS_PER_RUN = 60;
// Everything (momentum, bounce, zoom and turn animations, tap and wheel timers) must be over by then.
const SETTLE_BUDGET_MS = 5000;
const POINTER_TYPES = ['touch', 'touch', 'touch', 'mouse', 'pen'] as const;

(globalThis as Record<string, unknown>).WheelEvent = { DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 };

class FakeStage extends EventTarget {
  style = {} as CSSStyleDeclaration;
  constructor(private readonly width: number, private readonly height: number) { super(); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height } as DOMRect; }
  setPointerCapture() {}
}

function fakeLayer() {
  return { style: { transform: '' } } as HTMLElement;
}

const CAMERA_TRANSFORM = /^translate3d\((\S+)px, (\S+)px, 0\) scale\((\S+)\)$/;
const TRACK_TRANSFORM = /^translate3d\((\S+)px, 0, 0\)$/;

function readCamera(layer: HTMLElement): Camera {
  const match = CAMERA_TRANSFORM.exec(layer.style.transform);
  assert.ok(match, `unreadable camera transform "${layer.style.transform}"`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
}

function readTrackOffset(layer: HTMLElement) {
  const match = TRACK_TRANSFORM.exec(layer.style.transform);
  assert.ok(match, `unreadable track transform "${layer.style.transform}"`);
  return Number(match[1]);
}

function withProps<T extends Event>(event: T, props: Record<string, unknown>) {
  for (const [key, value] of Object.entries(props)) Object.defineProperty(event, key, { value });
  return event;
}

interface DownPointer {
  type: (typeof POINTER_TYPES)[number];
  x: number;
  y: number;
}

/** One reader stage with a page on it, driven by random pointers, wheel ticks and the passage of time. */
function simulate(seed: number) {
  const random = seededRandom(seed);
  const clock = new FakeFrameClock();
  clock.install();

  const viewport = { width: random.between(320, 1600), height: random.between(320, 1600) };
  const width = random.between(100, viewport.width);
  const height = random.between(100, viewport.height);
  const content = { x: (viewport.width - width) / 2, y: (viewport.height - height) / 2, width, height };
  const stage = new FakeStage(viewport.width, viewport.height);
  const layers = { camera: fakeLayer(), track: fakeLayer() };
  const reserved = new Set<number>();
  const settled: Camera[] = [];
  let engine: ViewerGestureEngine;
  const target: GestureTarget = {
    viewport,
    content,
    turnDistance: viewport.width + 24,
    canTurn: { next: random.next() < 0.7, previous: random.next() < 0.7 },
    onTap: () => undefined,
    // The owner shows another page (or song), and the hook recentres in that same commit.
    onTurn: () => engine.recentre(),
    isPointerReserved: pointerId => reserved.has(pointerId),
  };
  engine = new ViewerGestureEngine(stage as unknown as HTMLElement, layers, () => target, camera => settled.push(camera));

  const down = new Map<number, DownPointer>();
  let nextPointerId = 1;
  const pointer = (type: string, id: number, point: DownPointer) => withProps(new Event(type), {
    pointerId: id, pointerType: point.type, button: 0, clientX: point.x, clientY: point.y, timeStamp: clock.now,
  });
  const release = (id: number, kind: 'pointerup' | 'pointercancel') => {
    stage.dispatchEvent(pointer(kind, id, down.get(id)!));
    down.delete(id);
    reserved.delete(id);
  };

  const log: string[] = [];
  for (let step = 0; step < STEPS_PER_RUN; step += 1) {
    const action = pickAction(random, down.size);
    log.push(action);
    if (action === 'down') {
      const id = nextPointerId++;
      const point = { type: random.pick(POINTER_TYPES), x: random.between(0, viewport.width), y: random.between(0, viewport.height) };
      down.set(id, point);
      // A pen on a page is taken by the drawing layer, as the arbiter would.
      if (point.type === 'pen' && random.next() < 0.8) reserved.add(id);
      stage.dispatchEvent(pointer('pointerdown', id, point));
    } else if (action === 'drag') {
      const id = random.pick([...down.keys()]);
      const point = down.get(id)!;
      const [dx, dy] = [random.between(-80, 80), random.between(-80, 80)];
      for (let move = 0; move < random.integer(1, 8); move += 1) {
        point.x += dx;
        point.y += dy;
        clock.advance(8);
        stage.dispatchEvent(pointer('pointermove', id, point));
      }
    } else if (action === 'up' || action === 'cancel') {
      release(random.pick([...down.keys()]), action === 'up' ? 'pointerup' : 'pointercancel');
    } else if (action === 'reserve') {
      // A finger stroke granted or revoked between two events.
      const id = random.pick([...down.keys()]);
      if (reserved.has(id)) reserved.delete(id);
      else reserved.add(id);
    } else if (action === 'wheel') {
      stage.dispatchEvent(withProps(new Event('wheel', { cancelable: true }), {
        ctrlKey: random.next() < 0.6, deltaX: random.between(-200, 200), deltaY: random.between(-200, 200),
        deltaMode: random.pick([0, 1]), clientX: random.between(0, viewport.width), clientY: random.between(0, viewport.height),
      }));
    } else {
      clock.advance(random.pick([0, 16, 50, 120, 250, 400]));
    }
  }
  for (const id of [...down.keys()]) release(id, 'pointerup');
  clock.advance(SETTLE_BUDGET_MS);

  return { clock, engine, layers, settled, content, viewport, log };
}

function pickAction(random: SeededRandom, downCount: number) {
  if (downCount === 0) return random.pick(['down', 'down', 'wait', 'wheel']);
  if (downCount >= 3) return random.pick(['drag', 'up', 'cancel', 'wait']);
  return random.pick(['down', 'drag', 'drag', 'drag', 'up', 'up', 'cancel', 'reserve', 'wheel', 'wait']);
}

test('random gestures always end at rest, in bounds, with React told the final camera', () => {
  for (const seed of testSeeds(400)) {
    const { clock, engine, layers, settled, content, viewport, log } = simulate(seed);
    const context = `seed ${seed} (replay with TEST_SEED=${seed}); actions: ${log.join(' ')}`;

    assert.equal(clock.hasPendingFrame, false, `${context}: an animation never stopped`);
    const camera = readCamera(layers.camera);
    for (const value of [camera.x, camera.y, camera.scale]) assert.ok(Number.isFinite(value), `${context}: camera ${JSON.stringify(camera)}`);
    assert.ok(camera.scale >= MIN_ZOOM - 1e-9 && camera.scale <= MAX_ZOOM + 1e-9, `${context}: rested at zoom ${camera.scale}`);
    assert.ok(isSameCamera(camera, clampCamera(camera, content, viewport)), `${context}: rested out of bounds ${JSON.stringify(camera)}`);
    assert.equal(readTrackOffset(layers.track), 0, `${context}: page track left half-slid`);
    assert.equal((engine as unknown as { gesture: { kind: string } }).gesture.kind, 'idle', `${context}: gesture stuck`);

    // React renders sharp detail for the last settled camera; a stale one leaves the zoomed page blurry or misplaced.
    const reactCamera = settled.at(-1) ?? { scale: 1, x: 0, y: 0 };
    assert.ok(isSameCamera(reactCamera, camera), `${context}: React thinks ${JSON.stringify(reactCamera)}, screen shows ${JSON.stringify(camera)}`);
    engine.dispose();
  }
});
