import { clamp } from '@/shared/lib/geometry';
import { clampToRange, type Range } from './camera';

// iOS "normal" scroll deceleration (0.998 per ms), as an exponential rate per second.
const DECELERATION_PER_S = -Math.log(0.998) * 1000;
// Critically damped spring that pulls an overscrolled axis back; higher is snappier.
const BOUNCE_ANGULAR_FREQUENCY = 15;
const REST_SPEED_PX_PER_S = 8;
const REST_DISTANCE_PX = 0.5;
// Small fixed sub-steps keep the spring integration stable on slow frames.
const MAX_SUBSTEP_S = 1 / 240;
const VELOCITY_WINDOW_MS = 100;
// A shorter window is mostly jitter from the last frame or two, not a real fling.
const MIN_VELOCITY_SPAN_MS = 16;

/** Advances by `dt` seconds; returns false once the motion has come to rest. */
export type AnimationStep = (dt: number) => boolean;

export interface AxisMotion {
  value: number;
  /** px per second. */
  velocity: number;
  range: Range;
}

function stepAxis(axis: AxisMotion, dt: number) {
  const bound = clampToRange(axis.value, axis.range);
  if (bound === axis.value) {
    axis.velocity *= Math.exp(-DECELERATION_PER_S * dt);
  } else {
    const acceleration = -(BOUNCE_ANGULAR_FREQUENCY ** 2) * (axis.value - bound) - 2 * BOUNCE_ANGULAR_FREQUENCY * axis.velocity;
    axis.velocity += acceleration * dt;
  }
  axis.value += axis.velocity * dt;
}

function settleAxis(axis: AxisMotion) {
  const bound = clampToRange(axis.value, axis.range);
  if (Math.abs(axis.velocity) > REST_SPEED_PX_PER_S || Math.abs(bound - axis.value) > REST_DISTANCE_PX) return false;
  axis.value = bound;
  axis.velocity = 0;
  return true;
}

/** Native-scroll physics: momentum decays inside the range and springs back from past its edges. */
export function stepMomentum(axes: AxisMotion[], dt: number) {
  for (let remaining = dt; remaining > 0; remaining -= MAX_SUBSTEP_S) {
    const substep = Math.min(MAX_SUBSTEP_S, remaining);
    for (const axis of axes) stepAxis(axis, substep);
  }
  return !axes.map(settleAxis).every(Boolean);
}

function easeOutCubic(progress: number) {
  return 1 - (1 - progress) ** 3;
}

/** Eases from 0 to 1 over `durationMs`, handing `apply` the eased progress every frame. */
export function tween(durationMs: number, apply: (progress: number) => void): AnimationStep {
  let elapsedMs = 0;
  return dt => {
    elapsedMs += dt * 1000;
    const progress = Math.min(1, elapsedMs / durationMs);
    apply(easeOutCubic(progress));
    return progress < 1;
  };
}

/**
 * Duration of an ease-out-cubic tween over `distance` that opens at `speed` px/s, so a release carries on
 * at the finger's speed instead of jerking. Ease-out cubic starts at three times its average speed.
 */
export function flingDuration(distance: number, speed: number, minMs: number, maxMs: number) {
  if (speed <= 0) return maxMs;
  return clamp(((3 * Math.abs(distance)) / speed) * 1000, minMs, maxMs);
}

interface Sample {
  time: number;
  x: number;
  y: number;
}

export class VelocityTracker {
  private samples: Sample[] = [];

  reset() {
    this.samples = [];
  }

  add(x: number, y: number, time: number) {
    this.samples.push({ x, y, time });
    while (this.samples.length > 2 && time - this.samples[0]!.time > VELOCITY_WINDOW_MS) this.samples.shift();
  }

  /** px per second over the last window; zero when the pointer paused before `now`. */
  velocity(now: number) {
    const recent = this.samples.filter(sample => now - sample.time <= VELOCITY_WINDOW_MS);
    const first = recent[0];
    const last = recent.at(-1);
    if (!first || !last || last.time - first.time < MIN_VELOCITY_SPAN_MS) return { x: 0, y: 0 };
    const span = (last.time - first.time) / 1000;
    return { x: (last.x - first.x) / span, y: (last.y - first.y) / span };
  }
}
