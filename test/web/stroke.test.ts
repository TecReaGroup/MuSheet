import '../support/browser-global';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { MAX_POINTS_PER_STROKE, STROKE_COORDINATE_MAX, STROKE_COORDINATE_MIN, strokeSchema, type Stroke } from '../../contract/api';
import { findStrokeAt, paintStrokes } from '../../src/feature/annotation/stroke-render';
import { StrokeSampler } from '../../src/feature/annotation/stroke-sampler';

// Path ops one stroke may cost; a dense real stroke needs a few tens of thousands. Past this, painting is a freeze.
const PATH_OP_BUDGET = 2_000_000;
const PAGE = { width: 600, height: 800 };

class PathBudgetExceeded extends Error {}

let pathOps = 0;

/** Counts path ops instead of drawing, and aborts once a single paint would lock the main thread. */
class CountingPath2D {
  private count() {
    pathOps += 1;
    if (pathOps > PATH_OP_BUDGET) throw new PathBudgetExceeded(`more than ${PATH_OP_BUDGET} path ops`);
  }
  moveTo() { this.count(); }
  lineTo() { this.count(); }
  arc() { this.count(); }
  closePath() { this.count(); }
}

(globalThis as Record<string, unknown>).Path2D = CountingPath2D;

function fakeCanvas() {
  const context = {
    setTransform: () => undefined,
    getTransform: () => ({ a: 2 }),
    clearRect: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    fill: () => undefined,
  };
  return { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
}

function paintOne(stroke: Stroke) {
  paintStrokes(fakeCanvas(), [stroke], PAGE, { x: 0, y: 0, ...PAGE }, 2);
}

function pointerSample(clientX: number, clientY: number, timeStamp: number, pointerType = 'pen', pressure = 0.5) {
  return { clientX, clientY, timeStamp, pointerType, pressure };
}

beforeEach(() => { pathOps = 0; });

test('sampled points are page-relative, finite and within pressure range', () => {
  const sampler = new StrokeSampler({ left: 100, top: 50, width: 600, height: 800 } as DOMRect);
  for (let index = 0; index <= 100; index += 1) sampler.add(pointerSample(100 + index * 6, 50 + index * 8, index * 4, 'pen', index % 3 === 0 ? 0 : 0.7));
  const points = sampler.finish();
  assert.ok(points.length > 10);
  for (const [x, y, pressure] of points) {
    assert.ok(x >= -0.01 && x <= 1.01 && y >= -0.01 && y <= 1.01, `point ${x},${y} outside the page`);
    assert.ok(pressure > 0 && pressure <= 1, `pressure ${pressure}`);
  }
});

test('a very long stroke is capped at the server limit, tip included', () => {
  const sampler = new StrokeSampler({ left: 0, top: 0, width: 600, height: 800 } as DOMRect);
  for (let index = 0; index < MAX_POINTS_PER_STROKE * 2; index += 1) sampler.add(pointerSample(index * 3, (index * 7) % 800, index, 'mouse'));
  assert.ok(sampler.finish().length <= MAX_POINTS_PER_STROKE);
});

test('a still pen produces a single dot, not a pile of duplicates', () => {
  const sampler = new StrokeSampler({ left: 0, top: 0, width: 600, height: 800 } as DOMRect);
  for (let time = 0; time < 1000; time += 4) sampler.add(pointerSample(300, 400, time));
  assert.equal(sampler.finish().length, 1);
});

test('the eraser hits the topmost stroke under the finger, and nothing elsewhere', () => {
  const stroke = (points: Stroke['points']): Stroke => ({ tool: 'pen', color: '#000000', width: 0.003, points });
  const strokes = [stroke([[0.5, 0.5, 0.5]]), stroke([[0.5, 0.5, 0.5]]), stroke([[0.1, 0.1, 0.5]])];
  assert.equal(findStrokeAt(strokes, 300, 400, 6, PAGE.width, PAGE.height), 1);
  assert.equal(findStrokeAt(strokes, 60, 80, 6, PAGE.width, PAGE.height), 2);
  assert.equal(findStrokeAt(strokes, 590, 790, 6, PAGE.width, PAGE.height), -1);
});

test('painting a dense real-world stroke stays cheap', () => {
  const points: Stroke['points'] = Array.from({ length: MAX_POINTS_PER_STROKE }, (_, index) => [
    0.5 + 0.4 * Math.cos(index / 30), 0.5 + 0.4 * Math.sin(index / 17), 0.5,
  ]);
  paintOne({ tool: 'pen', color: '#000000', width: 0.003, points });
  assert.ok(pathOps < 200_000, `${pathOps} path ops`);
});

test('a pen dragged far off the page is clamped to the stored coordinate range', () => {
  const sampler = new StrokeSampler({ left: 0, top: 0, width: 10, height: 10 } as DOMRect);
  for (let index = 0; index < 50; index += 1) sampler.add(pointerSample(index * 1e6, -index * 1e6, index * 8));
  for (const [x, y] of sampler.finish()) {
    assert.ok(x >= STROKE_COORDINATE_MIN && x <= STROKE_COORDINATE_MAX && y >= STROKE_COORDINATE_MIN && y <= STROKE_COORDINATE_MAX, `${x},${y}`);
  }
});

// Whatever a client sends is clamped by the contract on save; even the most extreme stroke must paint at once.
test('a stroke with far-away coordinates, as stored, cannot freeze painting', () => {
  const stored = strokeSchema.parse({ tool: 'pen', color: '#000000', width: 0.1, points: [[-1e9, -1e9, 1], [1e9, 1e9, 1], [-1e9, 1e9, 1], [1e9, -1e9, 1]] });
  assert.doesNotThrow(() => paintOne(stored), PathBudgetExceeded);
});
