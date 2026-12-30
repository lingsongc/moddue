// How a pen or highlighter drawing is stored: one string with every stroke, separated by semicolons. A stroke is its first
// point, then each step from the last, in whole hundredths of a PDF point.
export type Stroke = readonly (readonly [number, number])[];

/** One drawing's points in all its strokes together, which keeps its record well within the sync limits. */
export const maxDrawingPoints = 5000;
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

const tolerance = 0.25;

/** Drops the points that change the line by less than a quarter of a point, always keeping its ends. */
export function simplifyStroke(stroke: Stroke): Stroke {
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
