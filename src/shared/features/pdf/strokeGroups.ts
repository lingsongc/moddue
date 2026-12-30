// Collects pen and highlighter strokes into drawings. Strokes made close together on one page in one style are stored together,
// which keeps the number of synced files down, and each drawing is ready to be stored: thinned, rounded and within the size limit.
// A stroke held still at its end can become a straight line or a shape, which is saved by itself.
import { maxDrawingPoints, maxDrawingStrokes, splitStroke, thinStroke, type Stroke } from './domain/strokes';
import { heldShape, type HeldShape } from './heldShape';

export type DrawingStyle = { kind: 'pen' | 'highlighter'; colour: string; width: number };
export type StrokeGroup<Page> = { page: Page; style: DrawingStyle; strokes: readonly Stroke[] };
/** stroke is how it was drawn before it became the shape. */
export type ShapedStroke<Page> = { page: Page; style: DrawingStyle; stroke: Stroke; shape: HeldShape };

const rest = 1500;
/** Writing without a rest is saved the first time the pen lifts after this long. */
const longest = 10_000;
/** How long the pen stays still before its stroke becomes a shape. */
const holding = 500;

type StrokeGroupOptions<Page> = {
  now(): number;
  /** Runs once after a delay, unless cancelled by calling what it returns. */
  after(delay: number, run: () => void): () => void;
  save(group: StrokeGroup<Page>): void;
  saveShaped(stroke: ShapedStroke<Page>): void;
  /** The stroke being drawn became a shape. */
  onHeld(): void;
};

export function createStrokeGroups<Page>({ now, after, save, saveShaped, onHeld }: StrokeGroupOptions<Page>) {
  let group: { page: Page; style: DrawingStyle; strokes: Stroke[]; points: number; startedAt: number; liftedAt: number } | null = null;
  let current: [number, number][] | null = null;
  let stopWaiting = () => {};
  let held: HeldShape | null = null;
  /** Where the pen was last seen to rest, and how far it can tremble from there. */
  let still: { at: Stroke[number]; within: number } | null = null;
  let stopHolding = () => {};

  const end = () => {
    stopWaiting();
    const finished = group;
    group = null;
    if (finished && finished.strokes.length > 0) save({ page: finished.page, style: finished.style, strokes: finished.strokes });
  };
  const wait = () => {
    stopWaiting();
    stopWaiting = after(rest, end);
  };
  const holdFrom = (at: Stroke[number], within: number) => {
    stopHolding();
    still = { at, within };
    stopHolding = after(holding, () => {
      const drawn = group && current && thinStroke(current);
      if (!drawn || drawn.length > maxDrawingPoints) return;
      held = heldShape(drawn, group!.style.kind);
      if (held) onHeld();
    });
  };
  const letGo = () => {
    stopHolding();
    still = held = null;
  };
  const keepStroke = () => {
    if (!group || !current) return;
    const stroke = thinStroke(current).map(([x, y]) => [round(x), round(y)] as const), shape = held;
    current = null;
    letGo();
    if (shape) {
      const { page, style } = group;
      end();
      saveShaped({ page, style, stroke, shape: rounded(shape) });
      return;
    }
    for (const part of splitStroke(seen(stroke), maxDrawingPoints)) {
      if (group.points + part.length > maxDrawingPoints || group.strokes.length === maxDrawingStrokes) {
        const { page, style }: { page: Page; style: DrawingStyle } = group;
        end();
        group = { page, style, strokes: [], points: 0, startedAt: now(), liftedAt: now() };
      }
      group.strokes.push(part);
      group.points += part.length;
    }
    group.liftedAt = now();
  };

  return {
    /** within is how far a pen held still may move, in points of the page. */
    press(page: Page, point: Stroke[number], style: DrawingStyle, within = 0) {
      keepStroke();
      // The time is checked too, because timers can run late.
      if (group && (group.page !== page || !isSame(group.style, style) || now() - group.liftedAt >= rest)) end();
      stopWaiting();
      group ??= { page, style, strokes: [], points: 0, startedAt: now(), liftedAt: now() };
      current = [[point[0], point[1]]];
      holdFrom(point, within);
    },
    move(point: Stroke[number]) {
      if (!current || !still) return;
      // A line follows the pen until it lifts; another shape stays where it was drawn.
      if (held) { if (held.kind === 'line') held = { ...held, stroke: [held.stroke[0], [point[0], point[1]]] }; return; }
      current.push([point[0], point[1]]);
      if (Math.hypot(point[0] - still.at[0], point[1] - still.at[1]) > still.within) holdFrom(point, still.within);
    },
    lift() {
      if (!group || !current) return;
      keepStroke();
      if (!group) return;
      if (now() - group.startedAt >= longest) end(); else wait();
    },
    /** Drops the stroke being drawn, but not the ones before it. */
    cancel() {
      if (!group || !current) return;
      current = null;
      letGo();
      if (group.strokes.length > 0) wait(); else group = null;
    },
    /** Ends the drawing now, with the stroke still being drawn. */
    finish() {
      keepStroke();
      end();
    },
    /** What is drawn and not saved yet. */
    drawn: (): (StrokeGroup<Page> & { current: Stroke | null; held: HeldShape | null }) | null => group && { page: group.page, style: group.style, strokes: group.strokes, current, held },
  };
}

const round = (value: number) => Math.round(value * 100) / 100;
const rounded = (shape: HeldShape): HeldShape => shape.kind === 'line' ? { ...shape, stroke: seen(shape.stroke.map(([x, y]) => [round(x), round(y)] as const)) }
  : { ...shape, box: { x: round(shape.box.x), y: round(shape.box.y), width: round(shape.box.width), height: round(shape.box.height) } };
const isDot = (stroke: Stroke) => stroke.every(([x, y]) => x === stroke[0][0] && y === stroke[0][1]);
/** A line too short to see, because the round pen makes a dot of it and a single point draws nothing. */
const dot = ([x, y]: Stroke[number]): Stroke => [[x, y], [round(x + 0.01), y]];
const seen = (stroke: Stroke) => isDot(stroke) ? dot(stroke[0]) : stroke;
const isSame = (a: DrawingStyle, b: DrawingStyle) => a.kind === b.kind && a.colour === b.colour && a.width === b.width;
