import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongDiagonal, cornerNear, newPictureBox, standing, type Box, type Point } from '../../src/shared/features/pdf/pictureFrame';

const page = { width: 600, height: 800 };
const isOnPage = ({ x, y, width, height }: Box) => x >= 0 && y >= 0 && x + width <= page.width + 1e-9 && y + height <= page.height + 1e-9;
const ratio = ({ width, height }: Pick<Box, 'width' | 'height'>) => width / height;

test('a new picture keeps its proportions, is at most half as wide as the page is seen and stays on the page', () => {
  assert.deepEqual(newPictureBox({ width: 100, height: 40 }, { x: 300, y: 400 }, page, 0), { x: 262.5, y: 385, width: 75, height: 30 });
  for (const turn of [0, 90, 180, 270]) for (const image of [{ width: 1300, height: 850 }, { width: 1080, height: 2400 }, { width: 200, height: 9000 }]) {
    for (const middle of [{ x: 300, y: 400 }, { x: 0, y: 0 }, { x: 600, y: 800 }]) {
      const box = newPictureBox(image, middle, page, turn);
      assert.ok(Math.abs(ratio(box) - ratio(image)) < 1e-9);
      assert.ok(box.width <= (turn % 180 ? page.height : page.width) / 2);
      assert.ok(isOnPage(standing(box, turn)), `${turn} ${image.height} ${middle.x}`);
    }
  }
});

test('a dragged corner keeps the proportions, stays on the page and can’t turn the picture inside out', () => {
  const frame = { x: 200, y: 300, width: 200, height: 100 };
  const corners: Point[] = [{ x: 200, y: 300 }, { x: 400, y: 300 }, { x: 200, y: 400 }, { x: 400, y: 400 }];
  for (const corner of corners) for (const to of [{ x: 350, y: 330 }, { x: -500, y: 900 }, { x: 2000, y: 2000 }, { x: 300, y: 350 }, { x: 0, y: 0 }]) {
    const fixed = { x: 600 - corner.x, y: 700 - corner.y };
    const at = alongDiagonal(frame, corner, to, page);
    const width = (at.x - fixed.x) * Math.sign(corner.x - fixed.x), height = (at.y - fixed.y) * Math.sign(corner.y - fixed.y);
    assert.ok(Math.abs(width / height - 2) < 1e-9);
    assert.ok(height >= 12 - 1e-9);
    assert.ok(isOnPage({ x: Math.min(at.x, fixed.x), y: Math.min(at.y, fixed.y), width, height }));
  }
  assert.deepEqual(alongDiagonal(frame, { x: 400, y: 400 }, { x: 440, y: 420 }, page), { x: 440, y: 420 });
});

test('a press near the middle of a side isn’t one on a corner', () => {
  const frame = { x: 200, y: 300, width: 200, height: 100 };
  assert.deepEqual(cornerNear(frame, { x: 405, y: 396 }), { x: 400, y: 400 });
  assert.equal(cornerNear(frame, { x: 398, y: 352 }), null);
});
