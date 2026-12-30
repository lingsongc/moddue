import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createErasing, type ErasableDrawing } from '../../src/shared/features/pdf/strokeEraser';

const line = (y: number) => [{ x: 10, y }, { x: 100, y }];
const drawing = (id: string, ...ys: number[]): ErasableDrawing => ({ id, width: 2, strokes: ys.map(line) });

test('a middle stroke goes and the others stay', () => {
  const erasing = createErasing([drawing('a', 20, 40, 60)], 4);
  assert.equal(erasing.over({ x: 50, y: 41 }), true);
  assert.deepEqual(erasing.left(), [{ id: 'a', strokes: [line(20), line(60)] }]);
});

test('a drawing with nothing left has no strokes', () => {
  const erasing = createErasing([drawing('a', 20)], 4);
  erasing.over({ x: 10, y: 20 });
  assert.deepEqual(erasing.left(), [{ id: 'a', strokes: [] }]);
});

test('one drag erases from every drawing it crosses, even when it moves fast', () => {
  const erasing = createErasing([drawing('a', 20, 40), drawing('b', 60), drawing('c', 200)], 4);
  assert.equal(erasing.over({ x: 50, y: 0 }), false);
  assert.equal(erasing.over({ x: 50, y: 100 }), true);
  assert.deepEqual(erasing.left(), [{ id: 'a', strokes: [] }, { id: 'b', strokes: [] }]);
});

test('passing near a stroke without touching it erases nothing', () => {
  const erasing = createErasing([drawing('a', 20)], 4);
  assert.equal(erasing.over({ x: 50, y: 30 }), false);
  assert.equal(erasing.over({ x: 150, y: 30 }), false);
  assert.deepEqual(erasing.left(), []);
});

test('a dot and a wide line are touched at their edge', () => {
  const erasing = createErasing([{ id: 'dot', width: 2, strokes: [[{ x: 50, y: 50 }]] }, { id: 'wide', width: 20, strokes: [line(200)] }], 4);
  assert.equal(erasing.over({ x: 53, y: 50 }), true);
  assert.deepEqual(erasing.left().map(({ id }) => id), ['dot']);
  const other = createErasing([{ id: 'wide', width: 20, strokes: [line(200)] }], 4);
  assert.equal(other.over({ x: 50, y: 212 }), true);
});

test('going over an erased stroke again changes nothing', () => {
  const erasing = createErasing([drawing('a', 20, 40)], 4);
  erasing.over({ x: 50, y: 20 });
  assert.equal(erasing.over({ x: 60, y: 20 }), false);
  assert.deepEqual(erasing.left(), [{ id: 'a', strokes: [line(40)] }]);
});
