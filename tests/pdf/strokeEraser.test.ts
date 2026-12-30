import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createErasing, type ErasableStroke } from '../../src/shared/features/pdf/strokeEraser';

const line = (y: number, width = 2): ErasableStroke => ({ width, points: [{ x: 10, y }, { x: 100, y }] });

test('only the stroke that is touched is erased', () => {
  const erasing = createErasing([line(20), line(40), line(60)], 4);
  assert.equal(erasing.over({ x: 50, y: 41 }), true);
  assert.deepEqual(erasing.erased(), [1]);
});

test('one drag erases every stroke it crosses, even when it moves fast', () => {
  const erasing = createErasing([line(20), line(40), line(60), line(200)], 4);
  assert.equal(erasing.over({ x: 50, y: 0 }), false);
  assert.equal(erasing.over({ x: 50, y: 100 }), true);
  assert.deepEqual(erasing.erased(), [0, 1, 2]);
});

test('passing near a stroke without touching it erases nothing', () => {
  const erasing = createErasing([line(20)], 4);
  assert.equal(erasing.over({ x: 50, y: 30 }), false);
  assert.equal(erasing.over({ x: 150, y: 30 }), false);
  assert.deepEqual(erasing.erased(), []);
});

test('a dot and a wide line are touched at their edge', () => {
  const erasing = createErasing([{ width: 2, points: [{ x: 50, y: 50 }] }, line(200, 20)], 4);
  assert.equal(erasing.over({ x: 53, y: 50 }), true);
  assert.deepEqual(erasing.erased(), [0]);
  const other = createErasing([line(200, 20)], 4);
  assert.equal(other.over({ x: 50, y: 212 }), true);
});

test('going over an erased stroke again changes nothing', () => {
  const erasing = createErasing([line(20), line(40)], 4);
  erasing.over({ x: 50, y: 20 });
  assert.equal(erasing.over({ x: 60, y: 20 }), false);
  assert.deepEqual(erasing.erased(), [0]);
});
