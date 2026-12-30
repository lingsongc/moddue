// Dragging folders, notes and files onto folders, with React Aria's drag and drop: in a list, onto the links above it and
// onto module folders. Files dragged from the computer are added where they are dropped.
import { createElement, useRef } from 'react';
import { useDrop } from 'react-aria';
import { isFileDropItem, useDragAndDrop, type DropItem, type DropOperation, type Key } from 'react-aria-components';
import type { Place, Placement } from '../../sync/placement';
import { moveItems, type NamedPlace } from './itemCommands';
import type { ItemRef } from './folderContents';
import { moveProblem } from './moveItems';
import styles from './components/DragPreview.module.css';

/** What is being dragged is known only here until it is dropped, because the browser hides it from drop targets. */
let dragged: { items: ItemRef[]; name: string | null } | null = null;

const itemDragType = 'application/x-moddue-item';
type Types = { has(type: string | symbol): boolean };
type AddFiles = (files: File[], to: Place) => void;

type ItemDraggingOptions = {
  placement: Placement | null;
  /** Null for a list whose items stay where they are. */
  itemOf: ((key: Key) => { ref: ItemRef; name: string } | null) | null;
  /** The folder a row stands for, or null when nothing can be dropped on it. */
  placeOf(key: Key): NamedPlace | null;
  /** The folder the list shows, where files dropped between rows go. */
  here: Place | null;
  /** Null where files can't be dropped. */
  onAddFiles: AddFiles | null;
};

export function useItemDragging({ placement, itemOf, placeOf, here, onAddFiles }: ItemDraggingOptions) {
  const { dragAndDropHooks } = useDragAndDrop({
    ...itemOf && { getItems: (keys: Set<Key>) => [...keys].map(key => {
      const name = itemOf(key)?.name ?? '';
      return { [itemDragType]: String(key), 'text/plain': name };
    }) },
    getAllowedDropOperations: () => ['move'],
    onDragStart: ({ keys }) => {
      const items = [...keys].flatMap(key => itemOf?.(key) ?? []);
      dragged = { items: items.map(item => item.ref), name: items.length === 1 ? items[0].name : null };
    },
    onDragEnd: () => { dragged = null; },
    renderDragPreview: items => createElement('div', { className: styles.preview }, createElement('span', { className: styles.name }, items[0]['text/plain']),
      items.length > 1 && createElement('span', { className: styles.count }, items.length)),
    getDropOperation(target, types) {
      if (target.type === 'root') return !types.has(itemDragType) && here && onAddFiles ? 'copy' : 'cancel';
      const to = target.dropPosition === 'on' ? placeOf(target.key) : null;
      return to ? dropOperation(types, to.place, placement, onAddFiles !== null) : 'cancel';
    },
    onItemDrop: ({ items, target }) => {
      const to = placeOf(target.key);
      if (to) drop(items, to, onAddFiles);
    },
    onRootDrop: ({ items }) => { if (here && onAddFiles) void addDropped(items, here, onAddFiles); },
  });
  return dragAndDropHooks;
}

/** Makes a link a place to drop items. */
export function useItemDropTarget(to: NamedPlace, placement: Placement | null) {
  const ref = useRef<HTMLAnchorElement>(null);
  const { dropProps, isDropTarget } = useDrop({
    ref,
    getDropOperation: types => dropOperation(types, to.place, placement, false),
    onDrop: ({ items }) => drop(items, to, null),
  });
  return { ref, dropProps, isDropTarget };
}

/** Whether a drag holds items from a list rather than files from the computer. */
export const holdsItems = (types: Types) => types.has(itemDragType);

function dropOperation(types: Types, to: Place, placement: Placement | null, takesFiles: boolean): DropOperation {
  if (!types.has(itemDragType)) return takesFiles ? 'copy' : 'cancel';
  return dragged && placement && !moveProblem(dragged.items, to, placement) ? 'move' : 'cancel';
}

function drop(items: DropItem[], to: NamedPlace, onAddFiles: AddFiles | null): void {
  if (dragged) void moveItems(dragged.items, dragged.name, to);
  else if (onAddFiles) void addDropped(items, to.place, onAddFiles);
}

async function addDropped(items: DropItem[], to: Place, onAddFiles: AddFiles): Promise<void> {
  onAddFiles(await Promise.all(items.filter(isFileDropItem).map(item => item.getFile())), to);
}
