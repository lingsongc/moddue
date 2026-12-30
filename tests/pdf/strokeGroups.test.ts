import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeStrokes, encodeStrokes, maxDrawingPoints, maxDrawingStrokes, splitStroke, straightLines, thinStroke, type Stroke } from '../../src/shared/features/pdf/domain/strokes';
import { createStrokeGroups, type ShapedStroke, type StrokeGroup } from '../../src/shared/features/pdf/strokeGroups';

const pen = { kind: 'pen', colour: '#c62828', width: 2 } as const;

/** Groups on a clock the test moves by hand. */
function open() {
  let time = 0, timer: { at: number; run(): void } | null = null;
  const saved: StrokeGroup<string>[] = [], shaped: ShapedStroke<string>[] = [];
  const groups = createStrokeGroups<string>({
    now: () => time,
    after(delay, run) {
      const mine = { at: time + delay, run };
      timer = mine;
      return () => { if (timer === mine) timer = null; };
    },
    save: group => { saved.push(group); },
    saveShaped: stroke => { shaped.push(stroke); },
    onHeld: () => {},
  });
  const wait = (ms: number) => {
    time += ms;
    if (timer && timer.at <= time) { const { run } = timer; timer = null; run(); }
  };
  const stroke = (y: number, ms = 200, page = 'one', style: typeof pen | { kind: 'highlighter'; colour: string; width: number } = pen) => {
    groups.press(page, [10, y], style);
    wait(ms);
    groups.move([60, y]);
    groups.lift();
  };
  return { groups, saved, shaped, wait, stroke, skip: (ms: number) => { time += ms; } };
}
const counts = (saved: readonly StrokeGroup<string>[]) => saved.map(({ strokes }) => strokes.length);

test('strokes close together become one drawing once the pen has rested', () => {
  const { saved, stroke, wait } = open();
  stroke(10); wait(1000); stroke(20); wait(1400); stroke(30);
  assert.deepEqual(saved, []);
  wait(1500);
  assert.deepEqual(saved, [{ page: 'one', style: pen, strokes: [[[10, 10], [60, 10]], [[10, 20], [60, 20]], [[10, 30], [60, 30]]] }]);
  stroke(40); wait(1500);
  assert.deepEqual(counts(saved), [3, 1]);
});

test('a rest ends the drawing even when the timer runs late', () => {
  const { saved, stroke, skip } = open();
  stroke(10); skip(5000); stroke(20);
  assert.deepEqual(counts(saved), [1]);
});

test('a slow stroke is never cut off by the rest before it', () => {
  const { saved, stroke, wait } = open();
  stroke(10); wait(1000); stroke(20, 4000);
  assert.deepEqual(saved, []);
  wait(1500);
  assert.deepEqual(counts(saved), [2]);
});

test('writing for 30 seconds without a rest saves along the way', () => {
  const { groups, saved, stroke, wait } = open();
  for (let i = 0; i < 75; i++) { stroke(i); wait(200); }
  assert.ok(saved.length >= 2, `${saved.length} saved while writing`);
  groups.finish();
  assert.equal(counts(saved).reduce((sum, count) => sum + count), 75);
});

test('another page, colour, width or tool starts another drawing', () => {
  const { groups, saved, stroke } = open();
  stroke(1); stroke(2, 200, 'two'); stroke(3, 200, 'two', { ...pen, colour: '#1d4ed8' } as never); stroke(4, 200, 'two', { ...pen, colour: '#1d4ed8', width: 4 } as never);
  stroke(5, 200, 'two', { kind: 'highlighter', colour: '#1d4ed8', width: 4 });
  groups.finish();
  assert.deepEqual(saved.map(({ page, style, strokes }) => [page, style.kind, style.width, strokes.length]),
    [['one', 'pen', 2, 1], ['two', 'pen', 2, 1], ['two', 'pen', 2, 1], ['two', 'pen', 4, 1], ['two', 'highlighter', 4, 1]]);
});

test('finishing keeps the stroke still being drawn, and only once', () => {
  const { groups, saved, stroke, wait } = open();
  stroke(10);
  groups.press('one', [10, 20], pen); groups.move([30, 20]);
  groups.finish();
  groups.move([90, 20]); groups.lift(); groups.finish(); wait(5000);
  assert.deepEqual(saved.map(({ strokes }) => strokes), [[[[10, 10], [60, 10]], [[10, 20], [30, 20]]]]);
});

test('a cancelled stroke leaves no mark, and the strokes before it are still saved', () => {
  const { groups, saved, stroke, wait } = open();
  groups.press('one', [5, 5], pen); groups.cancel(); wait(5000);
  assert.deepEqual(saved, []);
  stroke(10);
  groups.press('one', [5, 5], pen); groups.move([9, 9]); groups.cancel();
  wait(1500);
  assert.deepEqual(saved.map(({ strokes }) => strokes), [[[[10, 10], [60, 10]]]]);
});

test('holding the pen still at the end of a line straightens it, and it can still be aimed', () => {
  const { groups, saved, shaped, stroke, wait } = open();
  stroke(10);
  groups.press('one', [10, 50], pen, 2);
  for (let x = 20; x <= 100; x += 10) groups.move([x, 50 + (x % 20) / 10]);
  wait(200); groups.move([101, 50]); wait(400);
  assert.deepEqual(groups.drawn()!.held, { kind: 'line', stroke: [[10, 50], [101, 50]] });
  groups.move([100, 80]);
  groups.lift();
  assert.deepEqual(counts(saved), [1]);
  assert.deepEqual(shaped.map(({ page, style, shape }) => ({ page, style, shape })), [{ page: 'one', style: pen, shape: { kind: 'line', stroke: [[10, 50], [100, 80]] } }]);
  // As it was drawn, for Undo to bring back.
  assert.deepEqual([shaped[0].stroke[0], shaped[0].stroke.at(-1)], [[10, 50], [101, 50]]);
  stroke(90); wait(1500);
  assert.deepEqual(counts(saved), [1, 1]);
});

test('a pause while still moving, or after lifting, changes nothing', () => {
  const { groups, saved, shaped, wait } = open();
  groups.press('one', [10, 50], pen, 2);
  for (let x = 20; x <= 100; x += 10) { groups.move([x, 50]); wait(300); }
  assert.equal(groups.drawn()!.held, null);
  groups.lift(); wait(1500);
  assert.deepEqual([counts(saved), shaped], [[1], []]);
});

test('a straightened line that is cancelled leaves no mark', () => {
  const { groups, saved, shaped, wait } = open();
  groups.press('one', [10, 50], pen, 2); groups.move([100, 50]); wait(600);
  assert.notEqual(groups.drawn()!.held, null);
  groups.cancel(); wait(5000);
  assert.deepEqual([saved, shaped], [[], []]);
});

test('a dot is kept', () => {
  const { groups, saved } = open();
  groups.press('one', [10, 20], pen); groups.lift(); groups.finish();
  const [[dot]] = saved.map(({ strokes }) => strokes);
  assert.ok(dot.length >= 1);
  dot.forEach(([x, y]) => assert.ok(Math.hypot(x - 10, y - 20) < 0.5));
});

test('a dot made by a pen that trembles a little is a line too, not one place twice', () => {
  const { groups, saved } = open();
  groups.press('one', [10, 20], pen); groups.move([10.003, 20]); groups.move([10.001, 20.002]); groups.lift(); groups.finish();
  const [[dot]] = saved.map(({ strokes }) => strokes);
  assert.ok(new Set(dot.map(String)).size > 1);
});

/** A line every point of which matters, too close together for any to be added between them. */
const zigzag = (points: number, y = 0): Stroke => Array.from({ length: points }, (_, i) => [i / 2, y + (i % 2) / 2] as const);

test('a drawing that would hold too many points ends, and the next stroke starts another', () => {
  const { groups, saved } = open();
  for (const y of [0, 100, 200]) {
    const [first, ...rest] = zigzag(2000, y);
    groups.press('one', first, pen); rest.forEach(groups.move); groups.lift();
  }
  groups.finish();
  assert.deepEqual(counts(saved), [2, 1]);
});

test('a drawing that would hold too many strokes ends too', () => {
  const { groups, saved } = open();
  for (let i = 0; i <= maxDrawingStrokes; i++) { groups.press('one', [i, 0], pen); groups.move([i, 5]); groups.lift(); }
  groups.finish();
  assert.deepEqual(counts(saved), [maxDrawingStrokes, 1]);
});

test('a single stroke with too many points is split without losing one or leaving a gap', () => {
  const long = zigzag(12_000);
  const parts = splitStroke(long, maxDrawingPoints);
  parts.forEach((part, index) => {
    assert.ok(part.length <= maxDrawingPoints);
    if (index > 0) assert.deepEqual(part[0], parts[index - 1].at(-1));
  });
  assert.deepEqual(parts.flatMap((part, index) => index ? part.slice(1) : part), long);

  const { groups, saved } = open();
  groups.press('one', long[0], pen); long.slice(1).forEach(groups.move); groups.lift(); groups.finish();
  assert.deepEqual(saved.flatMap(({ strokes }) => strokes), parts);
  saved.forEach(({ strokes }) => assert.ok(strokes.flat().length <= maxDrawingPoints));
});

/** Quick handwriting: a curve the pen reports only every few points of the page. */
const curve: Stroke = Array.from({ length: 30 }, (_, i) => [20 + i * 4, 50 + Math.sin(i / 2.5) * 15] as const);
const farthest = (from: Stroke, line: Stroke) => Math.max(...from.map(point => Math.min(...line.slice(1).map((end, i) => distance(point, line[i], end)))));

test('lifting the pen and saving leave a stroke in the shape it had while it was drawn', () => {
  const { groups, saved } = open();
  groups.press('one', curve[0], pen); curve.slice(1).forEach(groups.move);
  const { current } = groups.drawn()!;
  groups.lift();
  const { strokes: [lifted] } = groups.drawn()!;
  groups.finish();
  const [before, after] = [straightLines(thinStroke(current!)), straightLines(lifted)];
  assert.ok(farthest(before, after) < 0.1);
  assert.ok(farthest(after, before) < 0.1);
  assert.deepEqual(saved[0].strokes, [lifted]);
});

test('a stroke is smoothed through every place the pen was, without corners', () => {
  const smooth = straightLines(curve);
  assert.deepEqual([smooth[0], smooth.at(-1)], [curve[0], curve.at(-1)]);
  assert.ok(farthest(curve, smooth) < 0.05);
  const turns = smooth.slice(2).map(([x, y], i) => {
    const [[ax, ay], [bx, by]] = [smooth[i], smooth[i + 1]];
    const turn = Math.abs(Math.atan2(y - by, x - bx) - Math.atan2(by - ay, bx - ax));
    return Math.min(turn, 2 * Math.PI - turn) * 180 / Math.PI;
  });
  assert.ok(Math.max(...turns) < 15, `turns by ${Math.max(...turns)} degrees at once`);
});

test('a stroke keeps to its path at a sharp corner, and out and back again', () => {
  const corner = straightLines([[0, 0], [20, 0], [40, 0], [40, 2], [40, 20]]);
  assert.ok(farthest(corner, [[0, 0], [40, 0], [40, 20]]) < 1);
  const back = straightLines([[0, 0], [10, 0], [0, 0]]);
  assert.ok(back.some(([x]) => x > 9.9));
  assert.ok(back.every(([x, y]) => x >= -0.5 && x <= 10.5 && Math.abs(y) < 0.5));
});

test('a pen held almost still adds few points', () => {
  const still: Stroke = Array.from({ length: 2000 }, (_, i) => [10 + Math.sin(i) / 20, 10 + i / 2000] as const);
  assert.ok(thinStroke(still).length < 20);
});

test('what is saved is exactly what a record gives back', () => {
  const { groups, saved } = open();
  groups.press('one', [10.12345, 20.98765], pen); groups.move([33.33333, 44.44444]); groups.lift(); groups.finish();
  assert.deepEqual(decodeStrokes(encodeStrokes(saved[0].strokes)), saved[0].strokes);
});

function distance([x, y]: readonly [number, number], [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]) {
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const along = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
  return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
}
