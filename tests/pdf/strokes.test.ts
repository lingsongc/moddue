import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeStrokes, encodeStrokes, type Stroke } from '../../src/shared/features/pdf/domain/strokes';

const near = (actual: Stroke[], expected: readonly Stroke[]) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((stroke, index) => {
    assert.equal(stroke.length, expected[index].length);
    stroke.forEach(([x, y], at) => {
      assert.ok(Math.abs(x - expected[index][at][0]) <= 0.01 && Math.abs(y - expected[index][at][1]) <= 0.01, `point ${at} of stroke ${index}`);
    });
  });
};

test('strokes come back within a hundredth of a point, however long the line', () => {
  const long: Stroke = Array.from({ length: 4000 }, (_, i) => [300 + Math.sin(i / 7) * 250.123, 400 + Math.cos(i / 11) * 333.337] as const);
  const strokes: Stroke[] = [long, [[12.345, 0]], [[-3.337, -8.111], [0, 0], [612, 792]]];
  near(decodeStrokes(encodeStrokes(strokes)), strokes);
});

test('reading strokes and writing them again gives the same text', () => {
  const encoded = encodeStrokes([[[1.005, 2.675], [3.14159, 2.71828], [3.2, 2.7]], [[9, 9]]]);
  assert.equal(encodeStrokes(decodeStrokes(encoded)), encoded);
});

test('malformed strokes are refused', () => {
  for (const encoded of ['', ';', '1', '1,2,3', '1,2;', '1.5,2', '1,2,x,4', '1,,2,3', ' 1,2', '1e3,2', '1,2;;3,4', '999999999999,1', 'NaN,1']) {
    assert.throws(() => decodeStrokes(encoded), /Invalid strokes/, JSON.stringify(encoded));
  }
});

test('a drawing with no points, or a position that isn’t a number, can’t be written', () => {
  assert.throws(() => encodeStrokes([]));
  assert.throws(() => encodeStrokes([[]]));
  assert.throws(() => encodeStrokes([[[Number.NaN, 1]]]));
  assert.throws(() => encodeStrokes([[[1, Number.POSITIVE_INFINITY]]]));
});
