// Where things are inserted into a note. Another device's edits redraw the whole note, so a place kept while a dialog is
// open or a file is saving is held in the shared text rather than as a number.
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { insertPoint } from '@tiptap/pm/transform';
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { fileNode } from '../../../sync/notes/noteText';

/** Where the held place is now, or null when what it was in is gone. */
export type HeldPosition = (state: EditorState) => number | null;

export function holdPosition(state: EditorState, position: number): HeldPosition {
  const { type, binding } = syncOf(state);
  const held = absolutePositionToRelativePosition(position, type, binding.mapping);
  return current => {
    const sync = syncOf(current);
    const found = relativePositionToAbsolutePosition(sync.doc, sync.type, held, sync.binding.mapping);
    return found === null || found < 0 || found > current.doc.content.size ? null : found;
  };
}

/** Holds one node, such as an equation, rather than a place: a place held before it stays in front of text typed there. */
export function holdNode(state: EditorState, position: number): HeldPosition {
  const held = holdElement(syncOf(state).type, state.doc, position);
  return current => held(syncOf(current).type, current.doc);
}

/** Follows the shared text's own element for the node at a position; null once it is deleted. */
export function holdElement(root: Y.XmlFragment, doc: ProseMirrorNode, position: number): (root: Y.XmlFragment, doc: ProseMirrorNode) => number | null {
  const place = doc.resolve(position);
  let element: Y.XmlElement | undefined;
  let parent: Y.XmlFragment = root;
  for (let depth = 0; depth <= place.depth; depth++) {
    element = childElements(parent, place.node(depth)).find(child => child.index === place.index(depth))?.element;
    if (!element) return () => null;
    parent = element;
  }
  const held = element!;
  return (currentRoot, currentDoc) => {
    const chain: Y.XmlElement[] = [];
    for (let item: unknown = held; item !== currentRoot; item = (item as Y.XmlElement).parent) {
      if (!(item instanceof Y.XmlElement) || item._item?.deleted) return null;
      chain.unshift(item);
    }
    let fragment = currentRoot;
    let node = currentDoc;
    let start = 0;
    for (const [depth, next] of chain.entries()) {
      const found = childElements(fragment, node).find(child => child.element === next);
      if (!found) return null;
      start += found.offset;
      if (depth === chain.length - 1) break;
      start += 1;
      fragment = next;
      node = node.child(found.index);
    }
    return start;
  };
}

// Pairs the shared text's elements with the editor's nodes: one text there covers a run of text nodes here.
function childElements(fragment: Y.XmlFragment, node: ProseMirrorNode) {
  const found: { element: Y.XmlElement; index: number; offset: number }[] = [];
  let index = 0;
  let offset = 0;
  const step = () => { offset += node.child(index).nodeSize; index++; };
  for (const element of fragment.toArray()) {
    if (element instanceof Y.XmlText) while (index < node.childCount && node.child(index).isText) step();
    else if (element instanceof Y.XmlElement && index < node.childCount) {
      found.push({ element, index, offset });
      step();
    }
  }
  return found;
}

function syncOf(state: EditorState) {
  const sync = ySyncPluginKey.getState(state);
  if (!sync) throw new Error('The note’s text isn’t open.');
  return sync;
}

/** What the place is inside that can't hold a block: a table's cells hold one paragraph, and code only text. */
export function closedAround({ doc }: EditorState, position: number): { kind: 'table' | 'code'; after: number } | null {
  const place = doc.resolve(position);
  for (let depth = 1; depth <= place.depth; depth++) {
    const { type } = place.node(depth);
    if (type.name === 'table') return { kind: 'table', after: place.after(depth) };
    if (type.spec.code) return { kind: 'code', after: place.after(depth) };
  }
  return null;
}

/** Whether something put in the text here would stick to what is before it. */
function needsSpace(doc: ProseMirrorNode, position: number): boolean {
  const before = doc.resolve(position).nodeBefore;
  return before !== null && (before.isText ? !/[\s([{“‘/]$/.test(before.text!) : before.type.name !== 'hardBreak');
}

/** Inserts something that sits in text, such as an inline equation, with the cursor after it and a space before it where it
 *  follows a word. A place between blocks, which is how an empty note's is held, takes the text nearest to it. */
export function insertInline(state: EditorState, position: number, node: ProseMirrorNode, after: readonly ProseMirrorNode[] = []): Transaction {
  const { doc, schema, tr } = state;
  const near = doc.resolve(position).parent.isTextblock ? position : Selection.near(doc.resolve(position)).from;
  if (!doc.resolve(near).parent.inlineContent) return insertBlocks(state, position, [schema.nodes.paragraph.create(null, [node, ...after])]);
  const space = needsSpace(doc, near) ? [schema.text(' ')] : [];
  const added = [...space, node, ...after];
  tr.insert(near, added);
  return tr.setSelection(TextSelection.create(tr.doc, near + added.reduce((size, item) => size + item.nodeSize, 0))).scrollIntoView();
}

/** Puts files in the text at a place, each followed by a space; code can't hold them, so there they go below it. */
export function insertFiles(state: EditorState, position: number, files: readonly { id: string; filename: string }[]): Transaction {
  const { nodes } = state.schema;
  const badges = files.flatMap(({ id, filename }) => [nodes[fileNode].create({ id, name: filename }), state.schema.text(' ')]);
  const { parent } = state.doc.resolve(position);
  if (parent.type.spec.code) return insertBlocks(state, position, [nodes.paragraph.create(null, badges)]);
  return insertInline(state, position, badges[0], badges.slice(1));
}

/** Replaces the search typed after @ with the file, and a space unless one follows. */
export function replaceWithFile(state: EditorState, { from, to }: { from: number; to: number }, { id, filename }: { id: string; filename: string }): Transaction {
  const badge = state.schema.nodes[fileNode].create({ id, name: filename });
  const spaced = /^\s/.test(state.doc.resolve(to).nodeAfter?.text ?? '');
  const tr = state.tr.replaceWith(from, to, spaced ? [badge] : [badge, state.schema.text(' ')]);
  return tr.setSelection(TextSelection.create(tr.doc, from + badge.nodeSize + 1)).scrollIntoView();
}

/** Inserts blocks at a place, or below the table or code it is in, and puts the cursor after them. An empty paragraph there
 *  is replaced. */
export function insertBlocks(state: EditorState, position: number, blocks: readonly ProseMirrorNode[]): Transaction {
  const { tr, schema } = state;
  if (!blocks.length) return tr;
  let from = closedAround(state, position)?.after ?? position;
  let to = from;
  const place = tr.doc.resolve(from);
  const index = place.depth ? place.index(place.depth - 1) : 0;
  if (place.parent.type === schema.nodes.paragraph && !place.parent.content.size
    && place.node(place.depth - 1).canReplaceWith(index, index + 1, blocks[0].type)) {
    from = place.before();
    to = place.after();
  } else if (place.parent.isTextblock) {
    const edge = insertPoint(tr.doc, from, blocks[0].type);
    if (edge === null) {
      tr.split(from);
      from++;
    } else from = edge;
    to = from;
  }
  tr.replaceWith(from, to, [...blocks]);
  const end = from + blocks.reduce((size, block) => size + block.nodeSize, 0);
  if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, schema.nodes.paragraph.create());
  return tr.setSelection(Selection.near(tr.doc.resolve(end))).scrollIntoView();
}

/** Puts an equation at a place, or changes the one there, moving it between text and its own block as asked. */
export function equationChange(state: EditorState, position: number, saved: ProseMirrorNode | null, latex: string, block: boolean): { tr: Transaction; node: ProseMirrorNode } {
  const { inlineMath, blockMath, paragraph } = state.schema.nodes;
  const type = block ? blockMath : inlineMath;
  if (saved?.type === type) {
    const tr = state.tr.setNodeMarkup(position, null, { ...saved.attrs, latex });
    return { tr, node: tr.doc.nodeAt(position)! };
  }
  const node = type.create({ latex });
  if (!block) {
    return { node, tr: saved ? state.tr.replaceWith(position, position + saved.nodeSize, paragraph.create(null, node)) : insertInline(state, position, node) };
  }
  if (!saved) return { node, tr: insertBlocks(state, position, [node]) };
  const change = state.tr.delete(position, position + saved.nodeSize);
  insertBlocks(state.apply(state.tr.delete(position, position + saved.nodeSize)), position, [node]).steps.forEach(step => change.step(step));
  return { node, tr: change.scrollIntoView() };
}
