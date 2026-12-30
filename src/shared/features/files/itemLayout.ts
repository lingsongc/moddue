// Where each row or tile of a long list goes, so only those on screen are drawn. React Aria's own layouts leave space around
// a grid and misplace drops once the page has scrolled, because they expect the list to scroll by itself.
import { Layout, LayoutInfo, Rect, Size, type DropTarget, type Key, type VirtualizerProps } from 'react-aria-components';
import type { NotesDisplayMode } from '../../shell/devicePreferences';

// React Aria exports the type of a list's items only through this one.
type Item = Exclude<VirtualizerProps<unknown>['layout'], new () => unknown> extends Layout<infer Node, infer _> ? Node : never;

const tileGap = 16;

export class ItemLayout extends Layout<Item> {
  private infos = new Map<Key, LayoutInfo>();
  // An item not in here is new or has changed, and is measured when it is drawn.
  private measured = new WeakSet<Item>();
  private width = 0;
  private height = 0;

  /** rem: the text size in pixels, which tiles grow with. heights: those measured before, so a list opened again is as tall
   *  as it was and Back finds its place. */
  constructor(private readonly mode: NotesDisplayMode, private readonly rem = 16, private readonly heights = new Map<Key, number>()) { super(); }

  /** The list's height is only that of its rows, so a change in it moves nothing. */
  shouldInvalidate(next: Rect, previous: Rect): boolean {
    return next.width !== previous.width;
  }

  update(): void {
    const { size: { width }, collection } = this.virtualizer!;
    if (width !== this.width) this.measured = new WeakSet();
    this.width = width;
    const { columns, tileWidth, step, inset } = this.columnsIn(width);
    const items = [...collection].filter(item => item.type === 'item');
    const infos = new Map<Key, LayoutInfo>();
    let y = 0;
    for (let start = 0; start < items.length; start += columns) {
      const row = items.slice(start, start + columns);
      const height = Math.max(...row.map(({ key }) => this.heights.get(key) ?? this.estimate));
      row.forEach((item, column) => {
        const info = new LayoutInfo('item', item.key, new Rect(column * step + inset, y, tileWidth, height));
        info.estimatedSize = !this.measured.has(item);
        info.allowOverflow = true;
        infos.set(item.key, info);
      });
      y += height + (start + columns < items.length ? this.gap : 0);
    }
    this.infos = infos;
    this.height = y;
  }

  getVisibleLayoutInfos(rect: Rect): LayoutInfo[] {
    return [...this.infos.values()].filter(info => info.rect.intersects(rect) || this.virtualizer!.isPersistedKey(info.key));
  }

  getLayoutInfo(key: Key): LayoutInfo | null {
    return this.infos.get(key) ?? null;
  }

  getContentSize(): Size {
    return new Size(this.width, this.height);
  }

  updateItemSize(key: Key, { height }: Size): boolean {
    const info = this.infos.get(key);
    if (!info) return false;
    const before = this.heights.get(key) ?? this.estimate;
    this.heights.set(key, height);
    this.measured.add(this.virtualizer!.collection.getItem(key)!);
    info.estimatedSize = false;
    return height !== before;
  }

  /** x and y count from the list's top left corner. Items are only dropped onto others, never between them. */
  getDropTargetFromPoint(x: number, y: number, isValid: (target: DropTarget) => boolean): DropTarget {
    const over = [...this.infos.values()].find(({ rect }) => x >= rect.x && x < rect.maxX && y >= rect.y && y < rect.maxY);
    const target = over && { type: 'item', key: over.key, dropPosition: 'on' } as const;
    return target && isValid(target) ? target : { type: 'root' };
  }

  private get gap() { return this.mode === 'grid' ? tileGap : 0; }

  // Used until a row or tile has been drawn and measured.
  private get estimate() { return this.mode === 'grid' ? 172 + 3 * this.rem : 58; }

  // As many tiles as fit at 10rem, at least two on a phone, sharing the width up to 13.75rem each.
  private columnsIn(width: number) {
    if (this.mode === 'list') return { columns: 1, tileWidth: width, step: 0, inset: 0 };
    const least = Math.max(1, Math.min(10 * this.rem, width / 2 - tileGap / 2));
    const columns = Math.max(1, Math.floor((width + tileGap) / (least + tileGap)));
    const share = (width - tileGap * (columns - 1)) / columns;
    const tileWidth = Math.max(0, Math.min(share, 13.75 * this.rem));
    return { columns, tileWidth, step: share + tileGap, inset: (share - tileWidth) / 2 };
  }
}
