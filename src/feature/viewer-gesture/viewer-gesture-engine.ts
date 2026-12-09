import { clamp, type Rect, type Size } from '@/shared/lib/geometry';
import {
  clampCamera,
  dragRubberBand,
  IDENTITY_CAMERA,
  isSameCamera,
  isZoomed,
  MAX_ZOOM,
  MIN_ZOOM,
  panRange,
  restingCamera,
  rubberBand,
  rubberBandScale,
  zoomAround,
  type Camera,
  type Point,
} from './camera';
import { flingDuration, stepMomentum, tween, VelocityTracker, type AnimationStep, type AxisMotion } from './motion';

const TAP_MAX_MOVE_PX = 10;
const TAP_MAX_DURATION_MS = 300;
// A single tap waits this long for a second one, so double-tap zoom never also toggles the chrome.
const DOUBLE_TAP_INTERVAL_MS = 200;
const DOUBLE_TAP_MAX_DISTANCE_PX = 40;
const DOUBLE_TAP_ZOOM = 2.5;
const ZOOM_ANIMATION_MS = 280;
// A released page drag turns once it has covered this share of the stage, or when flung.
const TURN_DISTANCE_RATIO = 0.2;
const TURN_FLING_SPEED_PX_PER_S = 400;
const TRACK_ANIMATION_MIN_MS = 140;
const TRACK_ANIMATION_MAX_MS = 320;
const WHEEL_ZOOM_SPEED = 0.01;
const WHEEL_LINE_PX = 16;
// Wheel and trackpad have no "fingers lifted" moment, so the camera settles once the wheel is quiet this long.
const WHEEL_SETTLE_DELAY_MS = 150;
// Longest frame the animations integrate, so a stalled tab resumes calmly instead of jumping.
const MAX_FRAME_S = 0.05;

export type TurnDirection = 'next' | 'previous';

export interface GestureTarget {
  viewport: Size;
  /** Where the current page(s) sit on the stage at 1×; zoom and pan keep it in view. */
  content: Rect;
  /** Distance between neighbouring slots on the page track. */
  turnDistance: number;
  /** Whether a neighbour slot is laid out on that side, ready to slide in. */
  canTurn: Record<TurnDirection, boolean>;
  onTap: () => void;
  /** A page drag was released past the threshold: called after the slide-in when `canTurn`, at once otherwise. */
  onTurn: (direction: TurnDirection) => void;
  /** Pointers that belong to someone else (a pen stroke, a palm); the gesture ignores them while this holds. */
  isPointerReserved: (pointerId: number) => boolean;
}

/** Elements the engine moves directly, outside React: the zoomed camera and the page track inside it. */
export interface GestureLayers {
  camera: HTMLElement | null;
  track: HTMLElement | null;
}

type Gesture =
  | { kind: 'idle' }
  /** One pointer down that has not moved far enough to be a drag yet: may still become a tap. */
  | { kind: 'press'; pointerId: number; start: Point; startTime: number }
  | { kind: 'pan'; pointerId: number; last: Point }
  /** Unzoomed horizontal drag that slides the page track. */
  | { kind: 'track'; pointerId: number; startX: number; startOffset: number }
  | { kind: 'pinch'; pointerIds: [number, number]; startDistance: number; startMidpoint: Point; startCamera: Camera }
  /** Nothing to do (e.g. a vertical drag at 1×) until every pointer lifts. */
  | { kind: 'ignored' };

/**
 * Owns every touch, pen and mouse pointer on the reader stage (`touch-action: none`) and turns them into
 * zoom, pan, page-track drags, taps and double taps, with native-feeling physics: rubber-band edges,
 * momentum, and pinch that hands over to pan when a finger lifts.
 *
 * Why JS owns panning instead of native scrolling: the browser never hands a running scroll to JS or back,
 * so pinch-during-pan and pan-after-pinch break whenever the two are split. Gesture frames only write
 * transforms; React hears about the camera once it has settled (`onSettle`) to render sharp detail.
 */
export class ViewerGestureEngine {
  private camera: Camera = IDENTITY_CAMERA;
  private settledCamera: Camera = IDENTITY_CAMERA;
  private trackOffset = 0;
  private gesture: Gesture = { kind: 'idle' };
  private readonly pointers = new Map<number, Point>();
  private readonly velocity = new VelocityTracker();
  private stageOrigin: Point = { x: 0, y: 0 };
  private animation: AnimationStep | null = null;
  private onAnimationEnd: (() => void) | null = null;
  private frame = 0;
  private lastFrameTime = 0;
  /** Set while a released page slides in: jumps to its end, so a new grab can start the next turn at once. */
  private finishTurn: (() => void) | null = null;
  private lastTap: { time: number; point: Point } | null = null;
  private singleTapTimer = 0;
  private wheelTimer = 0;

  constructor(
    private readonly stage: HTMLElement,
    private readonly layers: GestureLayers,
    private readonly target: () => GestureTarget,
    private readonly onSettle: (camera: Camera) => void,
  ) {
    stage.style.touchAction = 'none';
    // Capture phase: drawing layers stop propagation of the pointers they claim, but the engine must still
    // see those pointers to know when a revoked finger stroke joins a pinch.
    stage.addEventListener('pointerdown', this.handlePointerDown, { capture: true });
    stage.addEventListener('pointermove', this.handlePointerMove, { capture: true });
    stage.addEventListener('pointerup', this.handlePointerUp, { capture: true });
    stage.addEventListener('pointercancel', this.handlePointerUp, { capture: true });
    // Non-passive: only then can ctrl+wheel (trackpad pinch) be kept from zooming the whole page.
    stage.addEventListener('wheel', this.handleWheel, { passive: false });
    this.paint();
  }

  dispose() {
    this.stage.removeEventListener('pointerdown', this.handlePointerDown, { capture: true });
    this.stage.removeEventListener('pointermove', this.handlePointerMove, { capture: true });
    this.stage.removeEventListener('pointerup', this.handlePointerUp, { capture: true });
    this.stage.removeEventListener('pointercancel', this.handlePointerUp, { capture: true });
    this.stage.removeEventListener('wheel', this.handleWheel);
    this.stopAnimation();
    window.clearTimeout(this.singleTapTimer);
    window.clearTimeout(this.wheelTimer);
  }

  /** Back to an unzoomed, centred page: the content under the stage changed (page turned, layout resized). */
  recentre() {
    this.stopAnimation();
    window.clearTimeout(this.wheelTimer);
    this.finishTurn = null;
    this.camera = IDENTITY_CAMERA;
    this.trackOffset = 0;
    // A press holds no page geometry and may be the grab that just finished the turn, so it carries over.
    if (this.gesture.kind !== 'idle' && this.gesture.kind !== 'press') this.gesture = this.pointers.size > 0 ? { kind: 'ignored' } : { kind: 'idle' };
    this.paint();
    this.publishSettled();
  }

  paint() {
    const { camera, track } = this.layers;
    if (camera) camera.style.transform = `translate3d(${this.camera.x}px, ${this.camera.y}px, 0) scale(${this.camera.scale})`;
    if (track) track.style.transform = `translate3d(${this.trackOffset}px, 0, 0)`;
  }

  private handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.finishTurn?.();
    const bounds = this.stage.getBoundingClientRect();
    this.stageOrigin = { x: bounds.left, y: bounds.top };
    this.pointers.set(event.pointerId, this.toStagePoint(event));
    // Keeps the pointer's events coming even if the element under it unmounts mid-gesture (slots re-key on turns).
    // A drawing layer that claims the pointer captures it to itself right after, which takes precedence.
    this.stage.setPointerCapture(event.pointerId);
    // Grabbing moving content stops it where it is, as in native scrolling.
    this.stopAnimation();
    this.reconcile(event.timeStamp);
  };

  private handlePointerMove = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    const point = this.toStagePoint(event);
    this.pointers.set(event.pointerId, point);
    this.reconcile(event.timeStamp);
    this.applyMove(event.pointerId, point, event.timeStamp);
  };

  private handlePointerUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    // A pen dot never moves, so this is the first chance to notice it was claimed for drawing and is no tap.
    this.reconcile(event.timeStamp);
    const point = this.toStagePoint(event);
    this.pointers.delete(event.pointerId);
    const gesture = this.gesture;
    const isCancelled = event.type === 'pointercancel';

    if (gesture.kind === 'idle' || gesture.kind === 'ignored') {
      if (this.pointers.size === 0) this.gesture = { kind: 'idle' };
      this.restIfReleased(point);
      return;
    }
    if (gesture.kind === 'pinch') {
      if (gesture.pointerIds.includes(event.pointerId)) this.reconcile(event.timeStamp);
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;

    this.gesture = this.pointers.size > 0 ? { kind: 'ignored' } : { kind: 'idle' };
    if (gesture.kind === 'press' && !isCancelled && event.timeStamp - gesture.startTime < TAP_MAX_DURATION_MS) this.handleTap(point, event.timeStamp);
    if (gesture.kind === 'press') this.restIfReleased(point);
    if (gesture.kind === 'pan') this.releasePan(point, isCancelled ? null : event.timeStamp);
    if (gesture.kind === 'track') this.releaseTrack(isCancelled ? null : event.timeStamp);
  };

  /**
   * A grab freezes a running animation where it is (as native scrolling does), possibly past an edge or the zoom limits.
   * A release that starts no motion of its own (a tap, an ignored drag) must still bring the view back to rest,
   * or it stays there, and React, never told, keeps rendering detail for an older camera.
   */
  private restIfReleased(focal: Point) {
    if (!this.animation) this.comeToRest(focal);
  }

  private handleWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !isZoomed(this.camera)) return;
    event.preventDefault();
    if (this.finishTurn) return;
    this.stopAnimation();
    const { content, viewport } = this.target();
    const bounds = this.stage.getBoundingClientRect();
    const focal = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX : 1;
    const next = event.ctrlKey
      ? zoomAround(this.camera, clamp(this.camera.scale * Math.exp(-event.deltaY * unit * WHEEL_ZOOM_SPEED), MIN_ZOOM, MAX_ZOOM), focal)
      : { ...this.camera, x: this.camera.x - event.deltaX * unit, y: this.camera.y - event.deltaY * unit };
    this.camera = clampCamera(next, content, viewport);
    this.paint();
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => this.comeToRest(focal), WHEEL_SETTLE_DELAY_MS);
  };

  private toStagePoint(event: PointerEvent): Point {
    return { x: event.clientX - this.stageOrigin.x, y: event.clientY - this.stageOrigin.y };
  }

  private activePointerIds() {
    const { isPointerReserved } = this.target();
    return [...this.pointers.keys()].filter(pointerId => !isPointerReserved(pointerId));
  }

  /** Matches the gesture to the pointers it may use; reservations can change between any two events. */
  private reconcile(time: number) {
    const gesture = this.gesture;
    if (gesture.kind === 'ignored') return;
    const [first, second] = this.activePointerIds();

    if (first !== undefined && second !== undefined) {
      const isSamePinch = gesture.kind === 'pinch' && gesture.pointerIds.includes(first) && gesture.pointerIds.includes(second);
      if (!isSamePinch) this.startPinch(first, second);
      return;
    }
    if (first !== undefined) {
      if (gesture.kind === 'idle') {
        this.velocity.reset();
        this.gesture = { kind: 'press', pointerId: first, start: this.pointers.get(first)!, startTime: time };
      } else if (gesture.kind === 'pinch') {
        this.startPan(first);
      }
      return;
    }
    if (gesture.kind !== 'idle') this.abandonGesture(gesture);
  }

  /** The gesture's pointers were taken over (e.g. by a pen stroke): put things back without tapping or turning. */
  private abandonGesture(gesture: Exclude<Gesture, { kind: 'idle' | 'ignored' }>) {
    this.gesture = { kind: 'idle' };
    if (gesture.kind === 'track') this.animateTrack(0, 0);
    if (gesture.kind === 'pan' || gesture.kind === 'pinch') this.comeToRest();
  }

  private applyMove(pointerId: number, point: Point, time: number) {
    const gesture = this.gesture;
    const { content, viewport } = this.target();

    if (gesture.kind === 'pinch') {
      if (gesture.pointerIds.includes(pointerId)) this.updatePinch(gesture);
      return;
    }
    if (gesture.kind === 'idle' || gesture.kind === 'ignored' || gesture.pointerId !== pointerId) return;
    this.velocity.add(point.x, point.y, time);

    if (gesture.kind === 'press') {
      if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) > TAP_MAX_MOVE_PX) this.startDrag(gesture, point, time);
      return;
    }
    if (gesture.kind === 'pan') {
      const range = panRange(this.camera.scale, content, viewport);
      this.camera = {
        scale: this.camera.scale,
        x: dragRubberBand(this.camera.x, point.x - gesture.last.x, range.x, viewport.width),
        y: dragRubberBand(this.camera.y, point.y - gesture.last.y, range.y, viewport.height),
      };
      gesture.last = point;
    } else {
      this.trackOffset = rubberBand(gesture.startOffset + point.x - gesture.startX, this.trackRange(), viewport.width);
    }
    this.paint();
  }

  private startDrag(press: Extract<Gesture, { kind: 'press' }>, point: Point, time: number) {
    this.cancelPendingTap();
    const deltaX = point.x - press.start.x;
    const deltaY = point.y - press.start.y;
    // Starting from the press point lets the content catch up with the finger instead of lagging the slop distance.
    if (isZoomed(this.camera)) this.gesture = { kind: 'pan', pointerId: press.pointerId, last: press.start };
    else if (Math.abs(deltaX) > Math.abs(deltaY)) this.gesture = { kind: 'track', pointerId: press.pointerId, startX: press.start.x, startOffset: this.trackOffset };
    else this.gesture = { kind: 'ignored' };
    this.applyMove(press.pointerId, point, time);
  }

  private startPan(pointerId: number) {
    this.velocity.reset();
    this.gesture = { kind: 'pan', pointerId, last: this.pointers.get(pointerId)! };
  }

  private startPinch(firstId: number, secondId: number) {
    this.cancelPendingTap();
    if (this.trackOffset !== 0) this.animateTrack(0, 0);
    const first = this.pointers.get(firstId)!;
    const second = this.pointers.get(secondId)!;
    this.gesture = {
      kind: 'pinch',
      pointerIds: [firstId, secondId],
      startDistance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
      startMidpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      startCamera: this.camera,
    };
  }

  private updatePinch(pinch: Extract<Gesture, { kind: 'pinch' }>) {
    const { content, viewport } = this.target();
    const first = this.pointers.get(pinch.pointerIds[0])!;
    const second = this.pointers.get(pinch.pointerIds[1])!;
    const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    const { startCamera, startMidpoint } = pinch;
    const scale = rubberBandScale(startCamera.scale * (distance / pinch.startDistance));
    // The stage point first under the fingers stays under their midpoint, so moving both fingers pans too.
    const anchorX = (startMidpoint.x - startCamera.x) / startCamera.scale;
    const anchorY = (startMidpoint.y - startCamera.y) / startCamera.scale;
    const range = panRange(scale, content, viewport);
    this.camera = {
      scale,
      x: rubberBand(midpoint.x - anchorX * scale, range.x, viewport.width),
      y: rubberBand(midpoint.y - anchorY * scale, range.y, viewport.height),
    };
    this.paint();
  }

  private releasePan(point: Point, releaseTime: number | null) {
    const { content, viewport } = this.target();
    const resting = restingCamera(this.camera, point, content, viewport);
    if (resting.scale !== this.camera.scale) {
      this.animateCameraTo(resting);
      return;
    }
    const velocity = releaseTime === null ? { x: 0, y: 0 } : this.velocity.velocity(releaseTime);
    const range = panRange(this.camera.scale, content, viewport);
    const axisX: AxisMotion = { value: this.camera.x, velocity: velocity.x, range: range.x };
    const axisY: AxisMotion = { value: this.camera.y, velocity: velocity.y, range: range.y };
    this.animate(dt => {
      const isMoving = stepMomentum([axisX, axisY], dt);
      this.camera = { scale: this.camera.scale, x: axisX.value, y: axisY.value };
      return isMoving;
    });
  }

  private releaseTrack(releaseTime: number | null) {
    const offset = this.trackOffset;
    if (offset === 0) return;
    const { viewport, turnDistance, canTurn } = this.target();
    const velocityX = releaseTime === null ? 0 : this.velocity.velocity(releaseTime).x;
    const direction: TurnDirection = offset < 0 ? 'next' : 'previous';
    const towards = Math.sign(offset);
    const isFlung = velocityX * towards > TURN_FLING_SPEED_PX_PER_S;
    const isFarEnough = Math.abs(offset) > viewport.width * TURN_DISTANCE_RATIO && velocityX * towards > -TURN_FLING_SPEED_PX_PER_S;
    if (releaseTime === null || !(isFlung || isFarEnough)) {
      this.animateTrack(0, velocityX);
      return;
    }
    if (!canTurn[direction]) {
      // No page on that side (start or end of the score): spring back and let the owner decide, e.g. next song.
      this.animateTrack(0, velocityX);
      this.target().onTurn(direction);
      return;
    }
    const target = towards * turnDistance;
    const finishTurn = () => {
      this.finishTurn = null;
      this.stopAnimation();
      this.trackOffset = target;
      this.paint();
      this.target().onTurn(direction);
    };
    this.finishTurn = finishTurn;
    this.animateTrack(target, velocityX, finishTurn);
  }

  private handleTap(point: Point, time: number) {
    const previous = this.lastTap;
    if (previous && time - previous.time < DOUBLE_TAP_INTERVAL_MS && Math.hypot(point.x - previous.point.x, point.y - previous.point.y) < DOUBLE_TAP_MAX_DISTANCE_PX) {
      this.cancelPendingTap();
      this.toggleZoom(point);
      return;
    }
    this.lastTap = { time, point };
    this.singleTapTimer = window.setTimeout(() => {
      this.lastTap = null;
      this.target().onTap();
    }, DOUBLE_TAP_INTERVAL_MS);
  }

  private cancelPendingTap() {
    window.clearTimeout(this.singleTapTimer);
    this.lastTap = null;
  }

  private toggleZoom(focal: Point) {
    const { content, viewport } = this.target();
    const target = isZoomed(this.camera)
      ? clampCamera(IDENTITY_CAMERA, content, viewport)
      : restingCamera(zoomAround(this.camera, DOUBLE_TAP_ZOOM, focal), focal, content, viewport);
    this.animateCameraTo(target);
  }

  // Linear in x, y and scale alike: the zoom focal point is a fixed point of both ends, so it stays put throughout.
  private animateCameraTo(target: Camera) {
    const from = this.camera;
    this.animate(tween(ZOOM_ANIMATION_MS, progress => {
      this.camera = {
        scale: from.scale + (target.scale - from.scale) * progress,
        x: from.x + (target.x - from.x) * progress,
        y: from.y + (target.y - from.y) * progress,
      };
    }));
  }

  private animateTrack(target: number, velocityX: number, onEnd?: () => void) {
    const from = this.trackOffset;
    const distance = target - from;
    const speedTowardsTarget = Math.sign(distance) === Math.sign(velocityX) ? Math.abs(velocityX) : 0;
    const duration = flingDuration(distance, speedTowardsTarget, TRACK_ANIMATION_MIN_MS, TRACK_ANIMATION_MAX_MS);
    this.animate(tween(duration, progress => {
      this.trackOffset = from + distance * progress;
    }), onEnd);
  }

  private trackRange() {
    const { turnDistance, canTurn } = this.target();
    return { min: canTurn.next ? -turnDistance : 0, max: canTurn.previous ? turnDistance : 0 };
  }

  private viewportCentre(): Point {
    const { viewport } = this.target();
    return { x: viewport.width / 2, y: viewport.height / 2 };
  }

  private animate(step: AnimationStep, onEnd: () => void = () => this.comeToRest()) {
    this.stopAnimation();
    this.animation = step;
    this.onAnimationEnd = onEnd;
    this.lastFrameTime = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    const step = this.animation;
    if (!step) return;
    const dt = clamp((now - this.lastFrameTime) / 1000, 0, MAX_FRAME_S);
    this.lastFrameTime = now;
    const isRunning = step(dt);
    this.paint();
    if (isRunning) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const onEnd = this.onAnimationEnd;
    this.animation = null;
    this.onAnimationEnd = null;
    this.frame = 0;
    onEnd?.();
  };

  private stopAnimation() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.animation = null;
    this.onAnimationEnd = null;
  }

  /**
   * Brings the view to rest once no pointer drives it, one step per call; each animation calls it again when it ends.
   * Only one animation runs at a time, and a grab or a newer animation can cut one short (a pinch started mid-drag
   * stops the track sliding home, a tap stops a zoom bouncing back), so every end re-checks everything:
   * the page track goes home, then the camera into bounds, and only then is React told the camera, since a
   * settled view triggers detail rendering.
   */
  private comeToRest(focal: Point = this.viewportCentre()) {
    if (this.activePointerIds().length > 0) return;
    if (this.trackOffset !== 0) {
      this.animateTrack(0, 0);
      return;
    }
    const { content, viewport } = this.target();
    const resting = restingCamera(this.camera, focal, content, viewport);
    if (!isSameCamera(resting, this.camera)) {
      this.animateCameraTo(resting);
      return;
    }
    this.camera = resting;
    this.paint();
    this.publishSettled();
  }

  private publishSettled() {
    if (isSameCamera(this.camera, this.settledCamera)) return;
    this.settledCamera = this.camera;
    this.onSettle(this.camera);
  }
}
