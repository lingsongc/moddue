// One drag of the eraser over the strokes on a page: which of them it has touched.
import { distanceToLine, type Stroke } from './domain/strokes';

type Point = { x: number; y: number };
export type ErasableStroke = { width: number; points: readonly Point[] };

/** radius is how far from the pointer the eraser reaches, in the page's own units. */
export function createErasing(strokes: readonly ErasableStroke[], radius: number) {
  const targets = strokes.map(({ width, points }) => ({ points, reach: radius + width / 2, box: boxOf(points), isErased: false }));
  let last: Point | null = null;
  return {
    /** Moves the eraser to a point, touching everything on the way there; true when that erased something more. */
    over(point: Point): boolean {
      const from = last ?? point;
      const path = boxOf([from, point]);
      last = point;
      let isMore = false;
      for (const target of targets) {
        const { points, reach, box, isErased } = target;
        if (isErased || !isNear(path, box, reach) || !touches(points, from, point, reach)) continue;
        target.isErased = true;
        isMore = true;
      }
      return isMore;
    },
    /** The numbers of the strokes touched so far. */
    erased: () => targets.flatMap(({ isErased }, number) => isErased ? [number] : []),
  };
}

function touches(points: readonly Point[], from: Point, to: Point, reach: number): boolean {
  return points.some((point, i) => {
    const next = points[i + 1] ?? point;
    return cross(point, next, from, to) || Math.min(distance(from, point, next), distance(to, point, next), distance(point, from, to), distance(next, from, to)) <= reach;
  });
}

const pair = ({ x, y }: Point): Stroke[number] => [x, y];
const distance = (point: Point, a: Point, b: Point) => distanceToLine(pair(point), pair(a), pair(b));
/** Which side of the line from a to b a point is on. */
const side = (a: Point, b: Point, { x, y }: Point) => Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x));
const cross = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

type Box = { left: number; top: number; right: number; bottom: number };
const boxOf = (points: readonly Point[]) => points.reduce<Box>((box, { x, y }) =>
  ({ left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) }),
{ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
const isNear = (a: Box, b: Box, reach: number) =>
  a.left <= b.right + reach && b.left <= a.right + reach && a.top <= b.bottom + reach && b.top <= a.bottom + reach;
