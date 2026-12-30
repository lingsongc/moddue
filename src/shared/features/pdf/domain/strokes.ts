// How a pen or highlighter drawing is stored: one string with every stroke, separated by semicolons. A stroke is its first
// point, then each step from the last, in whole hundredths of a PDF point. The points are where the pen was; the line between them is
// the one smooth curve made here, so a stroke has the same shape while it is drawn, once it is saved and in a copy.
export type Stroke = readonly (readonly [number, number])[];

/** One drawing's points in all its strokes together, which keeps its record well within the sync limits. */
export const maxDrawingPoints = 5000;
/** Its strokes, because every change to one writes the changes to all of them again. */
export const maxDrawingStrokes = 100;
/** Further from the page's corner than any PDF page reaches, in points. */
export const maxPosition = 100_000;

const strokesFormat = /^-?\d{1,8}(?:,-?\d{1,8})*(?:;-?\d{1,8}(?:,-?\d{1,8})*)*$/;

export function encodeStrokes(strokes: readonly Stroke[]): string {
  const encoded = strokes.map(stroke => {
    let lastX = 0, lastY = 0;
    return stroke.map(([x, y]) => {
      // Each step is taken between rounded points, so rounding never adds up along the line.
      const nextX = Math.round(x * 100), nextY = Math.round(y * 100);
      const step = `${nextX - lastX},${nextY - lastY}`;
      [lastX, lastY] = [nextX, nextY];
      return step;
    }).join(',');
  }).join(';');
  decodeStrokes(encoded);
  return encoded;
}

/** Throws when the text isn't a drawing. */
export function decodeStrokes(encoded: string): Stroke[] {
  if (!strokesFormat.test(encoded)) throw new Error('Invalid strokes');
  return encoded.split(';').map(text => {
    const steps = text.split(',').map(Number);
    if (steps.length % 2) throw new Error('Invalid strokes');
    const stroke: [number, number][] = [];
    let x = 0, y = 0;
    for (let i = 0; i < steps.length; i += 2) {
      x += steps[i];
      y += steps[i + 1];
      if (Math.abs(x) > maxPosition * 100 || Math.abs(y) > maxPosition * 100) throw new Error('Invalid strokes');
      stroke.push([x / 100, y / 100]);
    }
    return stroke;
  });
}

/** Pen positions closer together than this are only the hand trembling, in points. */
const nearest = 0.3;

/** Drops the places too close to the one before to shape the line, always keeping its ends. */
export function thinStroke(drawn: Stroke): Stroke {
  if (drawn.length < 3) return drawn;
  const last = drawn[drawn.length - 1];
  const places = [drawn[0]];
  for (const place of drawn.slice(1, -1)) if (distance(place, places[places.length - 1]) >= nearest && distance(place, last) >= nearest) places.push(place);
  places.push(last);
  return places;
}

/** The stroke as an SVG path. A single point gets a tiny step, so it shows as a dot. */
export function strokePath(stroke: Stroke): string {
  const [[x, y]] = stroke;
  return `M${x} ${y}${stroke.length === 1 ? 'h.01' : curvesOf(stroke).map(([, start, end, to]) => `C${[...start, ...end, ...to].map(value => Number(value.toFixed(3))).join(' ')}`).join('')}`;
}

/** The stroke as straight lines too short to tell from its curve. */
export function straightLines(stroke: Stroke): Stroke {
  const points = stroke.slice(0, 1);
  for (const curve of curvesOf(stroke)) {
    const parts = Math.ceil(distance(curve[0], curve[3]) / 0.5);
    for (let part = 1; part < parts; part++) points.push(onCurve(curve, part / parts));
    points.push(curve[3]);
  }
  return simplifyStroke(points, 0.03);
}

type Curve = readonly [Stroke[number], Stroke[number], Stroke[number], Stroke[number]];
const curvesOf = (stroke: Stroke): Curve[] => stroke.slice(1).map((to, i) => {
  const from = stroke[i];
  return [from, ...handles(stroke[i - 1] ?? from, from, to, stroke[i + 2] ?? to), to];
});

/** Drops the points that change the line by less than the tolerance, always keeping its ends. */
function simplifyStroke(stroke: Stroke, tolerance: number): Stroke {
  if (stroke.length < 3) return stroke;
  const kept = new Set([0, stroke.length - 1]);
  const spans = [[0, stroke.length - 1]];
  while (spans.length > 0) {
    const [from, to] = spans.pop()!;
    let furthest = -1, most = tolerance;
    for (let i = from + 1; i < to; i++) {
      const away = distanceToLine(stroke[i], stroke[from], stroke[to]);
      if (away > most) { furthest = i; most = away; }
    }
    if (furthest < 0) continue;
    kept.add(furthest);
    spans.push([from, furthest], [furthest, to]);
  }
  return stroke.filter((_, i) => kept.has(i));
}

/** The Bézier handles of a centripetal Catmull-Rom curve, which unlike a plain one makes no loops at uneven points. */
function handles(before: Stroke[number], from: Stroke[number], to: Stroke[number], after: Stroke[number]): [Stroke[number], Stroke[number]] {
  const [a, b, c] = [distance(before, from), distance(from, to), distance(to, after)];
  const [rootA, rootB, rootC] = [a, b, c].map(Math.sqrt);
  const handle = (near: number, side: number, rootSide: number, own: Stroke[number], other: Stroke[number], beyond: Stroke[number]) => side === 0 ? own[near]
    : (side * other[near] - b * beyond[near] + (2 * side + 3 * rootSide * rootB + b) * own[near]) / (3 * rootSide * (rootSide + rootB));
  return [[handle(0, a, rootA, from, to, before), handle(1, a, rootA, from, to, before)], [handle(0, c, rootC, to, from, after), handle(1, c, rootC, to, from, after)]];
}

function onCurve([from, start, end, to]: Curve, along: number): Stroke[number] {
  const left = 1 - along;
  const at = (axis: 0 | 1) => left ** 3 * from[axis] + 3 * left ** 2 * along * start[axis] + 3 * left * along ** 2 * end[axis] + along ** 3 * to[axis];
  return [at(0), at(1)];
}

const distance = ([ax, ay]: Stroke[number], [bx, by]: Stroke[number]) => Math.hypot(bx - ax, by - ay);

/** Cuts a stroke into parts of at most the given number of points. Each part starts where the last one ended, so no gap shows. */
export function splitStroke(stroke: Stroke, most: number): Stroke[] {
  const parts = [stroke.slice(0, most)];
  for (let from = most - 1; from < stroke.length - 1; from += most - 1) parts.push(stroke.slice(from, from + most));
  return parts;
}

/** How far a point is from the nearest place on the line between two others. */
export function distanceToLine([x, y]: Stroke[number], [ax, ay]: Stroke[number], [bx, by]: Stroke[number]): number {
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const along = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
  return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
}
