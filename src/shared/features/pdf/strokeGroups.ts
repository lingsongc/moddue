// Collects pen and highlighter strokes into drawings. Strokes made close together on one page in one style are stored together,
// which keeps the number of synced files down, and each drawing is ready to be stored: thinned, rounded and within the size limit.
import { maxDrawingPoints, maxDrawingStrokes, splitStroke, thinStroke, type Stroke } from './domain/strokes';

export type DrawingStyle = { kind: 'pen' | 'highlighter'; colour: string; width: number };
export type StrokeGroup<Page> = { page: Page; style: DrawingStyle; strokes: readonly Stroke[] };

const rest = 1500;
/** Writing without a rest is saved the first time the pen lifts after this long. */
const longest = 10_000;

type StrokeGroupOptions<Page> = {
  now(): number;
  /** Runs once after a delay, unless cancelled by calling what it returns. */
  after(delay: number, run: () => void): () => void;
  save(group: StrokeGroup<Page>): void;
};

export function createStrokeGroups<Page>({ now, after, save }: StrokeGroupOptions<Page>) {
  let group: { page: Page; style: DrawingStyle; strokes: Stroke[]; points: number; startedAt: number; liftedAt: number } | null = null;
  let current: [number, number][] | null = null;
  let stopWaiting = () => {};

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
  const keepStroke = () => {
    if (!group || !current) return;
    const stroke = thinStroke(current).map(([x, y]) => [round(x), round(y)] as const);
    current = null;
    for (const part of splitStroke(isDot(stroke) ? dot(stroke[0]) : stroke, maxDrawingPoints)) {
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
    press(page: Page, point: Stroke[number], style: DrawingStyle) {
      keepStroke();
      // The time is checked too, because timers can run late.
      if (group && (group.page !== page || !isSame(group.style, style) || now() - group.liftedAt >= rest)) end();
      stopWaiting();
      group ??= { page, style, strokes: [], points: 0, startedAt: now(), liftedAt: now() };
      current = [[point[0], point[1]]];
    },
    move(point: Stroke[number]) { current?.push([point[0], point[1]]); },
    lift() {
      if (!group || !current) return;
      keepStroke();
      if (now() - group.startedAt >= longest) end(); else wait();
    },
    /** Drops the stroke being drawn, but not the ones before it. */
    cancel() {
      if (!group || !current) return;
      current = null;
      if (group.strokes.length > 0) wait(); else group = null;
    },
    /** Ends the drawing now, with the stroke still being drawn. */
    finish() {
      keepStroke();
      end();
    },
    /** What is drawn and not saved yet. */
    drawn: (): (StrokeGroup<Page> & { current: Stroke | null }) | null => group && { page: group.page, style: group.style, strokes: group.strokes, current },
  };
}

const round = (value: number) => Math.round(value * 100) / 100;
const isDot = (stroke: Stroke) => stroke.every(([x, y]) => x === stroke[0][0] && y === stroke[0][1]);
/** A line too short to see, because the round pen makes a dot of it and a single point draws nothing. */
const dot = ([x, y]: Stroke[number]): Stroke => [[x, y], [round(x + 0.01), y]];
const isSame = (a: DrawingStyle, b: DrawingStyle) => a.kind === b.kind && a.colour === b.colour && a.width === b.width;
