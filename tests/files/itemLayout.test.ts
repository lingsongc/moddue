import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rect, Size, type Key } from 'react-aria-components';
import { ItemLayout } from '../../src/shared/features/files/itemLayout';

function laidOut(mode: 'list' | 'grid', count: number, width: number, persisted: Key[] = [], heights?: Map<Key, number>) {
  const layout = new ItemLayout(mode, 16, heights);
  let items = Array.from({ length: count }, (_, index) => ({ key: `i${index}`, type: 'item' }));
  const collection = { [Symbol.iterator]: () => items[Symbol.iterator](), getItem: (key: Key) => items.find(item => item.key === key) ?? null };
  layout.virtualizer = { size: new Size(width, 0), collection, isPersistedKey: (key: Key) => persisted.includes(key) } as never;
  layout.update();
  return { layout, rect: (key: string) => layout.getLayoutInfo(key)!.rect,
    change: (next: typeof items) => { items = next; layout.update(); }, items: () => items };
}

for (const width of [280, 390, 700, 1200]) {
  test(`every tile fits in a ${width}px list without covering another`, () => {
    const { layout, rect } = laidOut('grid', 23, width);
    const rects = Array.from({ length: 23 }, (_, index) => rect(`i${index}`));
    for (const [index, tile] of rects.entries()) {
      assert.ok(tile.width > 0 && tile.x >= 0 && tile.maxX <= width + 0.01 && tile.maxY <= layout.getContentSize().height);
      assert.ok(rects.every((other, at) => at === index || !tile.intersects(other)));
    }
  });
}

test('only the items on screen are drawn, and the one with focus wherever it is', () => {
  const { layout, rect } = laidOut('list', 500, 600, ['i499']);
  const screen = new Rect(0, rect('i200').y, 600, 800);
  const keys = layout.getVisibleLayoutInfos(screen).map(info => info.key);
  assert.ok(keys.length < 30);
  assert.ok(keys.includes('i200') && keys.includes('i499') && !keys.includes('i0'));
});

test('a row drawn taller than expected covers no other, and is measured again only once it changes', () => {
  const { layout, rect, change, items } = laidOut('list', 3, 600);
  assert.equal(layout.updateItemSize('i0', new Size(600, 200)), true);
  layout.update();
  assert.ok(rect('i0').height >= 200 && rect('i0').maxY <= rect('i1').y);
  assert.equal(layout.getLayoutInfo('i0')!.estimatedSize, false);
  assert.equal(layout.updateItemSize('i0', new Size(600, 200)), false);
  change(items().map(item => ({ ...item })));
  assert.ok(rect('i0').height >= 200 && rect('i0').maxY <= rect('i1').y);
  assert.equal(layout.getLayoutInfo('i0')!.estimatedSize, true);
});

test('a drop lands on the item under the pointer, or on the list where that item takes none', () => {
  const { layout, rect } = laidOut('list', 100, 600);
  // The page has scrolled far down the list; the point still counts from the list's top.
  (layout.virtualizer as { visibleRect: Rect }).visibleRect = new Rect(0, rect('i50').y, 600, 800);
  const at = [300, rect('i60').y + 5] as const;
  assert.deepEqual(layout.getDropTargetFromPoint(...at, () => true), { type: 'item', key: 'i60', dropPosition: 'on' });
  assert.deepEqual(layout.getDropTargetFromPoint(...at, target => target.type === 'root'), { type: 'root' });
});

test('a list opened again puts every row where it was, so Back returns to the same one', () => {
  const heights = new Map<Key, number>();
  const first = laidOut('list', 50, 600, [], heights);
  for (let index = 0; index < 30; index++) first.layout.updateItemSize(`i${index}`, new Size(600, 60 + index));
  first.layout.update();
  const again = laidOut('list', 50, 600, [], heights);
  assert.equal(again.rect('i40').y, first.rect('i40').y);
  assert.equal(again.layout.getContentSize().height, first.layout.getContentSize().height);
});
