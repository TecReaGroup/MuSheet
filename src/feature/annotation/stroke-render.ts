import type { Stroke } from '@contract/api';
import type { Rect, Size } from '@/shared/lib/geometry';

const HIGHLIGHTER_ALPHA = 0.35;

// Width across pressure 0..1, as a factor of the stroke's nominal width. Pressure 0.5 (no sensor, older strokes) is ~1.
const MIN_WIDTH_FACTOR = 0.45;
const MAX_WIDTH_FACTOR = 1.35;
// How far a flattened curve may stray from the true one, in device pixels: below what the eye resolves.
const CURVE_TOLERANCE_DEVICE_PX = 0.25;

// Excalidraw's curve: lifts light touches so a soft start or end is not a hairline.
const easePressure = (pressure: number) => Math.sin((Math.min(Math.max(pressure, 0), 1) * Math.PI) / 2);

/** A point on the stroke's centre line and the ink's radius there, in page CSS pixels. */
interface InkNode {
  x: number;
  y: number;
  radius: number;
}

function inkNodes(stroke: Stroke, page: Size): InkNode[] {
  const halfWidth = (stroke.width * page.width) / 2;
  // A highlighter is a flat marker: pressure never changes its width.
  const radiusAt = stroke.tool === 'highlighter'
    ? () => halfWidth
    : (pressure: number) => halfWidth * (MIN_WIDTH_FACTOR + (MAX_WIDTH_FACTOR - MIN_WIDTH_FACTOR) * easePressure(pressure));
  return stroke.points.map(([x, y, pressure]) => ({ x: x * page.width, y: y * page.height, radius: Math.max(0.5, radiusAt(pressure)) }));
}

function midpoint(a: InkNode, b: InkNode): InkNode {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, radius: (a.radius + b.radius) / 2 };
}

function appendQuadratic(nodes: InkNode[], start: InkNode, control: InkNode, end: InkNode, tolerance: number) {
  // Uniform subdivision of a quadratic strays at most |start - 2·control + end| / (4n²) from the curve.
  const bendX = start.x - 2 * control.x + end.x;
  const bendY = start.y - 2 * control.y + end.y;
  const count = Math.max(1, Math.ceil(Math.sqrt(Math.hypot(bendX, bendY) / (4 * tolerance))));
  for (let step = 1; step <= count; step += 1) {
    const t = step / count;
    const [a, b, c] = [(1 - t) * (1 - t), 2 * (1 - t) * t, t * t];
    nodes.push({
      x: a * start.x + b * control.x + c * end.x,
      y: a * start.y + b * control.y + c * end.y,
      radius: a * start.radius + b * control.radius + c * end.radius,
    });
  }
}

/**
 * The centre line as quadratic curves through the midpoints between samples, controlled by the samples themselves,
 * flattened finely enough to look smooth. Each curve depends only on its three samples, so a new sample reshapes
 * only the stroke's tip: the rest of a stroke in progress never moves.
 */
function centreLine(samples: InkNode[], tolerance: number): InkNode[] {
  if (samples.length < 3) return samples;
  const nodes = [samples[0]!];
  let start = samples[0]!;
  for (let index = 1; index < samples.length - 1; index += 1) {
    const end = midpoint(samples[index]!, samples[index + 1]!);
    appendQuadratic(nodes, start, samples[index]!, end, tolerance);
    start = end;
  }
  nodes.push(samples.at(-1)!);
  return nodes;
}

/**
 * The region swept between two ink discs: the quadrilateral bounded by their outer tangent lines. Wound the same way
 * as `arc`, so with the discs themselves it fills as one union under the nonzero rule.
 */
function addTangentHull(path: Path2D, from: InkNode, to: InkNode) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  // One disc inside the other: the discs already cover the gap.
  if (distance <= Math.abs(from.radius - to.radius)) return;
  const [unitX, unitY] = [dx / distance, dy / distance];
  const sine = (from.radius - to.radius) / distance;
  const cosine = Math.sqrt(1 - sine * sine);
  const sideX = (sign: number) => sine * unitX - sign * cosine * unitY;
  const sideY = (sign: number) => sine * unitY + sign * cosine * unitX;
  path.moveTo(from.x + from.radius * sideX(-1), from.y + from.radius * sideY(-1));
  path.lineTo(to.x + to.radius * sideX(-1), to.y + to.radius * sideY(-1));
  path.lineTo(to.x + to.radius * sideX(1), to.y + to.radius * sideY(1));
  path.lineTo(from.x + from.radius * sideX(1), from.y + from.radius * sideY(1));
  path.closePath();
}

/**
 * The ink as one filled shape: a disc at every node and the tangent hull between neighbours. Exact for any width
 * change and any turn, and filled once, so a translucent highlighter never darkens where the stroke overlaps itself.
 * Rejected: offsetting a left and a right edge (perfect-freehand), which folds over itself at sharp turns and
 * recomputes every point on each new sample, so a stroke in progress twitched.
 */
function inkPath(stroke: Stroke, page: Size, tolerance: number) {
  const nodes = centreLine(inkNodes(stroke, page), tolerance);
  const path = new Path2D();
  for (const node of nodes) {
    path.moveTo(node.x + node.radius, node.y);
    path.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
  }
  for (let index = 1; index < nodes.length; index += 1) addTangentHull(path, nodes[index - 1]!, nodes[index]!);
  return path;
}

// Committed strokes never change, so their shape is built once per page size and resolution, not on every repaint.
const inkPathCache = new WeakMap<Stroke, { key: string; path: Path2D }>();

function cachedInkPath(stroke: Stroke, page: Size, tolerance: number) {
  const key = `${page.width}x${page.height}@${tolerance}`;
  const cached = inkPathCache.get(stroke);
  if (cached?.key === key) return cached.path;
  const path = inkPath(stroke, page, tolerance);
  inkPathCache.set(stroke, { key, path });
  return path;
}

function paintStroke(context: CanvasRenderingContext2D, stroke: Stroke, page: Size) {
  const pixelScale = context.getTransform().a;
  context.save();
  context.fillStyle = stroke.color;
  if (stroke.tool === 'highlighter') {
    context.globalAlpha = HIGHLIGHTER_ALPHA;
    context.globalCompositeOperation = 'multiply';
  }
  context.fill(cachedInkPath(stroke, page, CURVE_TOLERANCE_DEVICE_PX / pixelScale));
  context.restore();
}

/** Sizes the canvas to `region` at `pixelScale` and returns a context that draws in page CSS pixels. */
function pageContext(canvas: HTMLCanvasElement, region: Rect, pixelScale: number) {
  const pixelWidth = Math.round(region.width * pixelScale);
  const pixelHeight = Math.round(region.height * pixelScale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d')!;
  context.setTransform(pixelScale, 0, 0, pixelScale, -region.x * pixelScale, -region.y * pixelScale);
  return context;
}

/**
 * Clears and repaints a canvas covering `region` of a page laid out at `page` CSS size, at `pixelScale`
 * backing pixels per CSS pixel. A region smaller than the page is how zoomed-in detail stays sharp.
 */
export function paintStrokes(canvas: HTMLCanvasElement, strokes: Stroke[], page: Size, region: Rect, pixelScale: number) {
  const context = pageContext(canvas, region, pixelScale);
  context.clearRect(region.x, region.y, region.width, region.height);
  for (const stroke of strokes) paintStroke(context, stroke, page);
}

/** Paints one more stroke over a canvas `paintStrokes` already holds, as the topmost: the same pixels as a full repaint. */
export function paintAddedStroke(canvas: HTMLCanvasElement, stroke: Stroke, page: Size, region: Rect, pixelScale: number) {
  paintStroke(pageContext(canvas, region, pixelScale), stroke, page);
}

// Antialiased edge pixels beyond the ink's widest reach.
const LIVE_CLEAR_MARGIN_PX = 2;

/** Where a stroke's ink can reach, in page CSS pixels. */
function inkBounds(stroke: Stroke, page: Size): Rect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of stroke.points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  const reach = (stroke.width * page.width * MAX_WIDTH_FACTOR) / 2 + LIVE_CLEAR_MARGIN_PX;
  return {
    x: left * page.width - reach,
    y: top * page.height - reach,
    width: (right - left) * page.width + reach * 2,
    height: (bottom - top) * page.height + reach * 2,
  };
}

/**
 * Repaints the one stroke in progress on a canvas holding nothing else, clearing only where the previous paint
 * landed; returns where this one landed, to pass back next frame. Clearing the whole canvas every frame (rejected)
 * costs as much as the zoomed-in canvas is big, up to ~16M pixels, at stylus rate.
 */
export function repaintLiveStroke(canvas: HTMLCanvasElement, stroke: Stroke, previous: Rect | null, page: Size, region: Rect, pixelScale: number) {
  const context = pageContext(canvas, region, pixelScale);
  if (previous) context.clearRect(previous.x, previous.y, previous.width, previous.height);
  paintStroke(context, stroke, page);
  return inkBounds(stroke, page);
}

/**
 * Empties the live canvas and frees its backing store between strokes: kept at full size it held a page-sized
 * bitmap for every page in edit mode, though it shows ink only while a pen is down.
 */
export function releaseLiveCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/** Index of the topmost stroke within `radius` of a point, all in CSS pixels, or -1. */
export function findStrokeAt(strokes: Stroke[], x: number, y: number, radius: number, width: number, height: number) {
  for (let index = strokes.length - 1; index >= 0; index -= 1) {
    const stroke = strokes[index]!;
    const reach = radius + (stroke.width * width) / 2;
    const hit = stroke.points.some(([pointX, pointY]) => Math.hypot(pointX * width - x, pointY * height - y) <= reach);
    if (hit) return index;
  }
  return -1;
}
