import '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flingDuration, stepMomentum, tween, VelocityTracker, type AxisMotion } from '../../src/feature/viewer-gesture/motion';
import { seededRandom, testSeeds } from '../support/seeded-random';

const FRAME_S = 1 / 60;
// Ten seconds of frames: a fling or bounce still moving after that reads as a stuck animation.
const MAX_FRAMES = 600;

test('momentum always comes to rest inside its range, without NaN, from any release', () => {
  for (const seed of testSeeds(1000)) {
    const random = seededRandom(seed);
    const min = random.between(-3000, 0);
    const range = { min, max: min + random.between(0, 3000) };
    const axes: AxisMotion[] = [0, 1].map(() => ({
      value: random.between(range.min - 1500, range.max + 1500),
      velocity: random.between(-20_000, 20_000),
      range,
    }));
    let frames = 0;
    while (stepMomentum(axes, random.pick([FRAME_S, FRAME_S, 0.05, 0.001]))) {
      frames += 1;
      assert.ok(frames < MAX_FRAMES, `seed ${seed}: still moving after ${MAX_FRAMES} frames`);
    }
    for (const axis of axes) {
      assert.ok(Number.isFinite(axis.value), `seed ${seed}: value ${axis.value}`);
      assert.ok(axis.value >= range.min && axis.value <= range.max, `seed ${seed}: rested outside the range`);
    }
  }
});

test('a zero-length frame neither moves nor hangs', () => {
  const axes: AxisMotion[] = [{ value: 10, velocity: 500, range: { min: 0, max: 100 } }];
  assert.equal(stepMomentum(axes, 0), true);
  assert.equal(axes[0]!.value, 10);
});

test('a tween ends exactly at 1 and reports it', () => {
  const progress: number[] = [];
  const step = tween(100, value => progress.push(value));
  let frames = 0;
  while (step(FRAME_S)) frames += 1;
  assert.equal(progress.at(-1), 1);
  assert.ok(frames <= 7);
  assert.ok(progress.every((value, index) => index === 0 || value >= progress[index - 1]!));
});

test('fling duration stays within its bounds for any input', () => {
  for (const [distance, speed] of [[0, 0], [100, -5], [100, 0], [1e9, 1], [-300, 1e9], [300, Number.MIN_VALUE]]) {
    const duration = flingDuration(distance!, speed!, 140, 320);
    assert.ok(duration >= 140 && duration <= 320, `${distance}, ${speed} -> ${duration}`);
  }
});

test('velocity is zero after a pause and measures a steady drag', () => {
  const tracker = new VelocityTracker();
  for (let time = 0; time <= 100; time += 10) tracker.add(time * 2, 0, time);
  assert.ok(Math.abs(tracker.velocity(100).x - 2000) < 1);
  assert.deepEqual(tracker.velocity(400), { x: 0, y: 0 });
});

test('the velocity window stays small however long the drag', () => {
  const tracker = new VelocityTracker();
  for (let time = 0; time < 100_000; time += 4) tracker.add(time, time, time);
  assert.ok((tracker as unknown as { samples: unknown[] }).samples.length < 40);
});
