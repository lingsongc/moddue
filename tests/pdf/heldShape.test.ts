import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heldShape } from '../../src/shared/features/pdf/heldShape';
import type { Stroke } from '../../src/shared/features/pdf/domain/strokes';

/** A hand that wobbles by up to a point or so, the same way each time. */
const wobble = (stroke: Stroke): Stroke => stroke.map(([x, y], i) => [x + Math.sin(i * 1.7) * 1.2, y + Math.cos(i * 2.3) * 1.2] as const);
/** Points along straight sides, a few apart, as a pen reports them. */
const along = (...corners: Stroke): Stroke => corners.slice(1).flatMap(([x, y], i) => {
  const [fromX, fromY] = corners[i], steps = Math.ceil(Math.hypot(x - fromX, y - fromY) / 4);
  return Array.from({ length: steps }, (_, step) => [fromX + (x - fromX) * step / steps, fromY + (y - fromY) * step / steps] as const);
}).concat([corners.at(-1)!]);
const round = (width: number, height: number, turns = 1): Stroke => Array.from({ length: Math.ceil(60 * turns) + 1 }, (_, i) => [200 + Math.cos(i * Math.PI / 30) * width / 2, 200 + Math.sin(i * Math.PI / 30) * height / 2] as const);
const box = along([100, 100], [220, 100], [220, 180], [100, 180], [100, 100]);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 4, `${a} is not near ${b}`);

test('a wobbly line becomes straight between where it began and ended, in any direction', () => {
  for (const end of [[200, 100], [100, 200], [160, 170], [30, 60]] as const) {
    const drawn = wobble(along([100, 100], end));
    assert.deepEqual(heldShape(drawn, 'pen'), { kind: 'line', stroke: [drawn[0], drawn.at(-1)] });
  }
});

test('a rough box becomes a rectangle and a rough circle an ellipse, where they were drawn', () => {
  const rectangle = heldShape(wobble(box), 'pen');
  assert.ok(rectangle?.kind === 'rectangle');
  near(rectangle.box.x, 100); near(rectangle.box.y, 100); near(rectangle.box.width, 120); near(rectangle.box.height, 80);
  for (const [width, height] of [[80, 80], [160, 60]]) {
    const ellipse = heldShape(wobble(round(width, height)), 'pen');
    assert.ok(ellipse?.kind === 'ellipse');
    near(ellipse.box.x, 200 - width / 2); near(ellipse.box.width, width); near(ellipse.box.height, height);
  }
});

test('a circle that isn’t quite closed, or goes a little past its start, still counts', () => {
  assert.equal(heldShape(round(80, 80, 0.93), 'pen')?.kind, 'ellipse');
  assert.equal(heldShape(round(80, 80, 1.15), 'pen')?.kind, 'ellipse');
});

test('handwriting and other drawings stay as they are', () => {
  const kept: Record<string, Stroke> = {
    'a dot': [[10, 10]],
    'a small letter l': along([10, 30], [11, 10]),
    'a small letter o': round(12, 14),
    'a curve': round(120, 120, 0.4),
    'a corner': along([100, 100], [200, 100], [200, 180]),
    'a line drawn there and back': along([100, 100], [200, 100], [100, 101]),
    'a triangle': along([100, 100], [200, 100], [150, 20], [100, 100]),
    'a diamond': along([100, 100], [150, 50], [200, 100], [150, 150], [100, 100]),
    'a wavy line': Array.from({ length: 80 }, (_, i) => [100 + i * 2, 100 + Math.sin(i / 5) * 15] as const),
    'a spiral': Array.from({ length: 200 }, (_, i) => [200 + Math.cos(i / 10) * i / 3, 200 + Math.sin(i / 10) * i / 3] as const),
  };
  for (const [name, stroke] of Object.entries(kept)) assert.equal(heldShape(stroke, 'pen'), null, name);
});

test('the highlighter only makes straight lines', () => {
  assert.equal(heldShape(along([100, 100], [200, 101]), 'highlighter')?.kind, 'line');
  assert.equal(heldShape(box, 'highlighter'), null);
});
