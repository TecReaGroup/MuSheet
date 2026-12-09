import '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampCamera,
  dragRubberBand,
  MAX_ZOOM,
  MIN_ZOOM,
  panRange,
  restingCamera,
  rubberBand,
  rubberBandScale,
  zoomAround,
} from '../../src/feature/viewer-gesture/camera';
import { seededRandom, testSeeds, type SeededRandom } from '../support/seeded-random';

const EPSILON = 1e-6;

function randomScene(random: SeededRandom) {
  const viewport = { width: random.between(200, 2000), height: random.between(200, 2000) };
  const width = random.between(50, viewport.width);
  const height = random.between(50, viewport.height);
  const content = { x: random.between(0, viewport.width - width), y: random.between(0, viewport.height - height), width, height };
  return { viewport, content };
}

test('a clamped camera never shows empty space beside content larger than the viewport', () => {
  for (const seed of testSeeds(500)) {
    const random = seededRandom(seed);
    const { viewport, content } = randomScene(random);
    const scale = random.between(MIN_ZOOM, MAX_ZOOM);
    const camera = clampCamera({ scale, x: random.between(-5000, 5000), y: random.between(-5000, 5000) }, content, viewport);
    for (const [start, size, offset, viewportSize] of [
      [content.x, content.width, camera.x, viewport.width],
      [content.y, content.height, camera.y, viewport.height],
    ] as const) {
      const left = offset + start * scale;
      const right = offset + (start + size) * scale;
      if (size * scale > viewportSize) {
        assert.ok(left <= EPSILON && right >= viewportSize - EPSILON, `seed ${seed}: content edge inside the viewport`);
      } else {
        assert.ok(Math.abs(left - (viewportSize - right)) < 1e-6, `seed ${seed}: small content not centred`);
      }
    }
  }
});

test('zooming around a point keeps that point still', () => {
  for (const seed of testSeeds(200)) {
    const random = seededRandom(seed);
    const camera = { scale: random.between(1, 4), x: random.between(-500, 500), y: random.between(-500, 500) };
    const focal = { x: random.between(0, 1000), y: random.between(0, 1000) };
    const stagePoint = { x: (focal.x - camera.x) / camera.scale, y: (focal.y - camera.y) / camera.scale };
    const zoomed = zoomAround(camera, random.between(1, 4), focal);
    assert.ok(Math.abs(zoomed.x + stagePoint.x * zoomed.scale - focal.x) < 1e-6);
    assert.ok(Math.abs(zoomed.y + stagePoint.y * zoomed.scale - focal.y) < 1e-6);
  }
});

test('the rubber band never lets content travel more than one viewport past its edge', () => {
  const range = { min: -300, max: 0 };
  for (const value of [-1e9, -5000, -301, 1, 800, 1e9]) {
    const stretched = rubberBand(value, range, 1000);
    assert.ok(stretched >= range.min - 1000 && stretched <= range.max + 1000, `${value} -> ${stretched}`);
    assert.ok(Number.isFinite(stretched));
  }
});

test('dragging an overscrolled axis by zero leaves it where it is', () => {
  const range = { min: -300, max: 0 };
  for (const value of [-450, -301, 50, 400, 950]) {
    assert.ok(Math.abs(dragRubberBand(value, 0, range, 1000) - value) < 1, `moved from ${value}`);
  }
});

test('dragging past an edge keeps the value finite, however far the finger goes', () => {
  let value = 0;
  for (let step = 0; step < 10_000; step += 1) value = dragRubberBand(value, 500, { min: -300, max: 0 }, 800);
  assert.ok(Number.isFinite(value) && value < 800);
});

test('pinch past the zoom limits only stretches, and a release settles inside them', () => {
  for (const raw of [0.01, 0.5, 0.99, 4.01, 10, 1000]) {
    const stretched = rubberBandScale(raw);
    assert.ok(stretched > 0 && Number.isFinite(stretched));
    const { viewport, content } = randomScene(seededRandom(1));
    const resting = restingCamera({ scale: stretched, x: 0, y: 0 }, { x: 100, y: 100 }, content, viewport);
    assert.ok(resting.scale >= MIN_ZOOM && resting.scale <= MAX_ZOOM, `${raw} rested at ${resting.scale}`);
  }
});

test('releasing just above 1× snaps back to exactly 1× and centred', () => {
  const viewport = { width: 800, height: 600 };
  const content = { x: 100, y: 50, width: 600, height: 500 };
  const resting = restingCamera({ scale: 1.03, x: -40, y: 20 }, { x: 400, y: 300 }, content, viewport);
  assert.deepEqual(resting, clampCamera({ scale: 1, x: 0, y: 0 }, content, viewport));
  const range = panRange(1, content, viewport);
  assert.equal(range.x.min, range.x.max);
});
