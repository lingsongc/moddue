// Tells what a stroke held still at its end was meant to be: a straight line, a rectangle or an ellipse. Anything unclear stays as
// it was drawn, because a pause in handwriting must never change it.
import { distanceToLine, type Stroke } from './domain/strokes';

export type HeldShape = { kind: 'line'; stroke: Stroke } | { kind: 'rectangle' | 'ellipse'; box: { x: number; y: number; width: number; height: number } };

/** Larger than most letters, in PDF points. */
const shortestLine = 30, longestSide = 30, shortestSide = 15;

export function heldShape(stroke: Stroke, tool: 'pen' | 'highlighter'): HeldShape | null {
  if (stroke.length < 2) return null;
  return lineOf(stroke) ?? (tool === 'pen' ? closedShapeOf(stroke) : null);
}

function lineOf(stroke: Stroke): HeldShape | null {
  const start = stroke[0], end = stroke[stroke.length - 1], length = distance(start, end);
  if (length < shortestLine || stroke.some(point => distanceToLine(point, start, end) > length * 0.06)) return null;
  // Longer than it reaches when it goes back over itself.
  return lengthOf(stroke) <= length * 1.3 ? { kind: 'line', stroke: [start, end] } : null;
}

function closedShapeOf(stroke: Stroke): HeldShape | null {
  const xs = stroke.map(([x]) => x), ys = stroke.map(([, y]) => y);
  const x = least(xs), y = least(ys), width = -least(xs.map(value => -value)) - x, height = -least(ys.map(value => -value)) - y;
  if (Math.max(width, height) < longestSide || Math.min(width, height) < shortestSide) return null;
  if (distance(stroke[0], stroke[stroke.length - 1]) > (width + height) * 0.25) return null;

  // On a square two units wide around the middle, both shapes are the same whatever their size.
  const places = stroke.map(([left, top]) => [(left - x) / width * 2 - 1, (top - y) / height * 2 - 1] as const);
  let turned = 0, drawn = 0, offEllipse = 0, offRectangle = 0;
  for (let i = 1; i < places.length; i++) {
    const [ax, ay] = places[i - 1], [bx, by] = places[i], step = distance(places[i - 1], places[i]);
    turned += Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    drawn += step;
    offEllipse += step * Math.abs(Math.hypot(bx, by) - 1);
    offRectangle += step * Math.abs(Math.max(Math.abs(bx), Math.abs(by)) - 1);
  }
  const turns = Math.abs(turned) / (2 * Math.PI), off = Math.min(offEllipse, offRectangle) / drawn;
  if (turns < 0.85 || turns > 1.3 || off > 0.1) return null;
  return { kind: offRectangle < offEllipse ? 'rectangle' : 'ellipse', box: { x, y, width, height } };
}

const distance = ([ax, ay]: Stroke[number], [bx, by]: Stroke[number]) => Math.hypot(bx - ax, by - ay);
const least = (values: readonly number[]) => values.reduce((found, value) => Math.min(found, value), Infinity);
const lengthOf = (stroke: Stroke) => stroke.reduce((sum, point, i) => i ? sum + distance(stroke[i - 1], point) : 0, 0);
