// One drag of the eraser over the drawings on a page: which strokes it has touched, and what is left of each drawing.
import { distanceToLine, type Stroke } from './domain/strokes';

type Point = { x: number; y: number };
export type ErasableDrawing = { id: string; width: number; strokes: readonly (readonly Point[])[] };

/** radius is how far from the pointer the eraser reaches, in the page's own units. */
export function createErasing(drawings: readonly ErasableDrawing[], radius: number) {
  const targets = drawings.map(({ id, width, strokes }) => ({ id, reach: radius + width / 2, strokes: strokes.map(points => ({ points, box: boxOf(points), isErased: false })) }));
  let last: Point | null = null;
  return {
    /** Moves the eraser to a point, touching everything on the way there; true when that erased something more. */
    over(point: Point): boolean {
      const from = last ?? point;
      const path = boxOf([from, point]);
      last = point;
      let isMore = false;
      for (const { reach, strokes } of targets) {
        for (const stroke of strokes) {
          if (stroke.isErased || !isNear(path, stroke.box, reach) || !touches(stroke.points, from, point, reach)) continue;
          stroke.isErased = true;
          isMore = true;
        }
      }
      return isMore;
    },
    /** The drawings touched so far, each with its strokes that are left. */
    left: () => targets.filter(({ strokes }) => strokes.some(({ isErased }) => isErased))
      .map(({ id, strokes }) => ({ id, strokes: strokes.filter(({ isErased }) => !isErased).map(({ points }) => points) })),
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
