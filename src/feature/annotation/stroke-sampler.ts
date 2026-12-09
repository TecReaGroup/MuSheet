import { clampStrokeCoordinate, clampStrokePressure, MAX_POINTS_PER_STROKE, type Stroke } from '@contract/api';

type Point = Stroke['points'][number];

interface PointerSample {
  clientX: number;
  clientY: number;
  pressure: number;
  pointerType: string;
  timeStamp: number;
}

// One Euro filter (Casiez et al., CHI 2012), the usual filter for pointer and stylus input: strong smoothing at low
// speed, where hand jitter shows, and almost none at high speed, where lag would. Tuned in screen pixels, so the
// feel does not change with zoom.
const POSITION_MIN_CUTOFF_HZ = 6;
// Per px/s of speed: how quickly the filter opens up as the pointer speeds up.
const POSITION_SPEED_COEFFICIENT = 0.02;
const DERIVATIVE_CUTOFF_HZ = 1;
// Closer samples add nothing but zero-length segments.
const MIN_SAMPLE_DISTANCE_PX = 0.75;

// Without a pressure sensor, width follows speed (as signature_pad does): slow is full, fast is thin.
// Speed is low-passed first, so a single fast sample never pinches the line.
const SPEED_SMOOTHING = 0.3;
const FAST_SPEED_PX_PER_MS = 3;
const SLOW_PRESSURE = 0.72;
const FAST_PRESSURE = 0.3;
// A pen touching down can report 0; that must start the line thin, not invisible.
const MIN_PEN_PRESSURE = 0.08;
// Weight of each new pressure reading: stylus pressure jitters sample to sample.
const PRESSURE_SMOOTHING = 0.3;
// Stored precision: 1e-5 of a page is ~0.1px on a 3000px page at 4× zoom, and halves the JSON of a full-precision point.
const COORDINATE_SCALE = 1e5;
const PRESSURE_SCALE = 1e3;

function roundTo(scale: number, value: number) {
  return Math.round(value * scale) / scale;
}

function smoothingFactor(cutoffHz: number, elapsedSeconds: number) {
  const timeConstant = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + timeConstant / elapsedSeconds);
}

class OneEuroFilter {
  private state: { value: number; derivative: number; time: number } | null = null;

  filter(value: number, timeMs: number) {
    if (!this.state) {
      this.state = { value, derivative: 0, time: timeMs };
      return value;
    }
    // Coalesced samples can share a timestamp.
    const elapsedSeconds = Math.max((timeMs - this.state.time) / 1000, 0.001);
    const rawDerivative = (value - this.state.value) / elapsedSeconds;
    const derivative = this.state.derivative + smoothingFactor(DERIVATIVE_CUTOFF_HZ, elapsedSeconds) * (rawDerivative - this.state.derivative);
    const cutoff = POSITION_MIN_CUTOFF_HZ + POSITION_SPEED_COEFFICIENT * Math.abs(derivative);
    const filtered = this.state.value + smoothingFactor(cutoff, elapsedSeconds) * (value - this.state.value);
    this.state = { value: filtered, derivative, time: timeMs };
    return filtered;
  }
}

interface ScreenPoint {
  x: number;
  y: number;
  time: number;
}

/**
 * Turns one pointer's samples into stroke points: jitter-filtered, deduplicated, each with a pressure (measured or
 * from speed). Points are final once added, so the stroke drawn live is exactly the one saved.
 */
export class StrokeSampler {
  private readonly filterX = new OneEuroFilter();
  private readonly filterY = new OneEuroFilter();
  private readonly points: Point[] = [];
  private lastKept: ScreenPoint | null = null;
  private lastRaw: PointerSample | null = null;
  private speed = 0;
  private pressure: number | null = null;

  /** `bounds`: the page's on-screen box, captured once per stroke; points are stored relative to it. */
  constructor(private readonly bounds: DOMRect) {}

  add(sample: PointerSample) {
    this.lastRaw = sample;
    const screen = { x: this.filterX.filter(sample.clientX, sample.timeStamp), y: this.filterY.filter(sample.clientY, sample.timeStamp), time: sample.timeStamp };
    const previous = this.lastKept;
    if (previous && Math.hypot(screen.x - previous.x, screen.y - previous.y) < MIN_SAMPLE_DISTANCE_PX) return;
    this.lastKept = screen;
    this.push(screen, this.nextPressure(sample, screen, previous));
  }

  /** The points so far, plus the unfiltered pointer position: the filter's slight lag never shows as a gap at the tip. */
  livePoints(): Point[] {
    const tip = this.tipPoint();
    return tip ? [...this.points, tip] : this.points;
  }

  /** Ends the stroke where the pointer lifted, at the last pressure: a lifting pen reports 0, which pinched the end. */
  finish(): Point[] {
    const tip = this.tipPoint();
    if (tip && this.points.length < MAX_POINTS_PER_STROKE) this.points.push(tip);
    return this.points;
  }

  private tipPoint(): Point | null {
    const raw = this.lastRaw;
    const kept = this.lastKept;
    if (!raw || !kept || this.pressure === null) return null;
    if (Math.hypot(raw.clientX - kept.x, raw.clientY - kept.y) < MIN_SAMPLE_DISTANCE_PX) return null;
    return this.toPagePoint(raw.clientX, raw.clientY, this.pressure);
  }

  private nextPressure(sample: PointerSample, screen: ScreenPoint, previous: ScreenPoint | null) {
    const measured = sample.pointerType === 'pen' ? Math.max(sample.pressure, MIN_PEN_PRESSURE) : this.pressureFromSpeed(screen, previous);
    this.pressure = this.pressure === null ? measured : this.pressure + (measured - this.pressure) * PRESSURE_SMOOTHING;
    return this.pressure;
  }

  private pressureFromSpeed(screen: ScreenPoint, previous: ScreenPoint | null) {
    if (previous) {
      const elapsedMs = Math.max(screen.time - previous.time, 1);
      const instantSpeed = Math.hypot(screen.x - previous.x, screen.y - previous.y) / elapsedMs;
      this.speed += (instantSpeed - this.speed) * SPEED_SMOOTHING;
    }
    const fastness = Math.min(this.speed / FAST_SPEED_PX_PER_MS, 1);
    return SLOW_PRESSURE + (FAST_PRESSURE - SLOW_PRESSURE) * fastness;
  }

  private push(screen: ScreenPoint, pressure: number) {
    if (this.points.length >= MAX_POINTS_PER_STROKE) return;
    this.points.push(this.toPagePoint(screen.x, screen.y, pressure));
  }

  // Bounds come from getBoundingClientRect, which includes the viewer's zoom, so points stay page-relative at any zoom.
  private toPagePoint(clientX: number, clientY: number, pressure: number): Point {
    return [
      roundTo(COORDINATE_SCALE, clampStrokeCoordinate((clientX - this.bounds.left) / this.bounds.width)),
      roundTo(COORDINATE_SCALE, clampStrokeCoordinate((clientY - this.bounds.top) / this.bounds.height)),
      roundTo(PRESSURE_SCALE, clampStrokePressure(pressure)),
    ];
  }
}
