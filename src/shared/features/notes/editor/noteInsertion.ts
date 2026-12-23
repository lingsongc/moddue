// Where things are inserted into a note. Another device's edits redraw the whole note, so a place kept while a dialog is
// open or a file is saving is held in the shared text rather than as a number.
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { insertPoint } from '@tiptap/pm/transform';
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey } from '@tiptap/y-tiptap';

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

/** Inserts something that sits in text, such as an inline equation, with the cursor after it. A place between blocks, which is
 *  how an empty note's is held, takes the text nearest to it. */
export function insertInline(state: EditorState, position: number, node: ProseMirrorNode): Transaction {
  const { doc, schema, tr } = state;
  const near = doc.resolve(position).parent.isTextblock ? position : Selection.near(doc.resolve(position)).from;
  if (!doc.resolve(near).parent.inlineContent) return insertBlocks(state, position, [schema.nodes.paragraph.create(null, node)]);
  tr.insert(near, node);
  return tr.setSelection(TextSelection.create(tr.doc, near + node.nodeSize)).scrollIntoView();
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
