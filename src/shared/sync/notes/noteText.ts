// Reads a note's Yjs document without the editor: joining saved updates, and the plain text, image IDs and file IDs in it.
import * as Y from 'yjs';

/** The fragment of the Yjs document that holds the text. */
export const noteFragment = 'default';
/** An image's address is this followed by its attachment ID. */
export const attachmentScheme = 'attachment:';
/** The node for a file placed in the text, holding its attachment ID and its name when it was added. */
export const fileNode = 'file';

export type NoteContents = { text: string; imageIds: string[]; fileIds: string[] };

const textBlocks = new Set(['paragraph', 'heading', 'codeBlock']);

/** One v2 update holding everything in the given ones, keeping edits whose earlier edits haven't arrived; null for none. */
export function joinUpdates(updates: readonly Uint8Array[]): Uint8Array | null {
  if (updates.length === 0) return null;
  if (updates.length === 1) return updates[0];
  const doc = new Y.Doc();
  try {
    for (const update of updates) Y.applyUpdateV2(doc, update);
    return Y.encodeStateAsUpdateV2(doc);
  } finally {
    doc.destroy();
  }
}

/** Both texts as one, and whether the incoming one added or deleted anything. A Yjs state vector doesn't show deletions. */
export function mergeText(current: Uint8Array | null, incoming: Uint8Array): { text: Uint8Array; changed: boolean } {
  const doc = new Y.Doc();
  try {
    if (current) Y.applyUpdateV2(doc, current);
    const before = Y.snapshot(doc);
    Y.applyUpdateV2(doc, incoming);
    return { text: Y.encodeStateAsUpdateV2(doc), changed: !Y.equalSnapshots(before, Y.snapshot(doc)) };
  } finally {
    doc.destroy();
  }
}

/** Whether both hold exactly the same edits and deletions. */
export function sameText(first: Uint8Array, second: Uint8Array): boolean {
  return !mergeText(first, second).changed && !mergeText(second, first).changed;
}

export function readUpdate(update: Uint8Array | null): NoteContents {
  const doc = new Y.Doc();
  try {
    if (update) Y.applyUpdateV2(doc, update);
    return readNoteText(doc);
  } finally {
    doc.destroy();
  }
}

/** The same text with each image pointing at its replacement; images without one stay. */
export function replaceImages(update: Uint8Array, replacements: ReadonlyMap<string, string>): Uint8Array {
  if (replacements.size === 0) return update;
  const doc = new Y.Doc();
  const visit = (node: unknown): void => {
    if (!(node instanceof Y.XmlElement)) return;
    const source = node.nodeName === 'image' ? String(node.getAttribute('src') ?? '') : '';
    const replacement = source.startsWith(attachmentScheme) ? replacements.get(source.slice(attachmentScheme.length)) : undefined;
    if (replacement) node.setAttribute('src', `${attachmentScheme}${replacement}`);
    node.toArray().forEach(visit);
  };
  try {
    Y.applyUpdateV2(doc, update);
    doc.transact(() => doc.getXmlFragment(noteFragment).toArray().forEach(visit));
    return Y.encodeStateAsUpdateV2(doc);
  } finally {
    doc.destroy();
  }
}

/** Plain text, one line for each block, and the attachment IDs of its images and of the files placed in it. */
export function readNoteText(doc: Y.Doc): NoteContents {
  const lines: string[] = [];
  const imageIds = new Set<string>();
  const fileIds = new Set<string>();

  const inline = (node: unknown): string => {
    if (node instanceof Y.XmlText) return node.toDelta().map((part: { insert: unknown }) => typeof part.insert === 'string' ? part.insert : '').join('');
    if (!(node instanceof Y.XmlElement)) return '';
    if (node.nodeName === 'hardBreak') return '\n';
    if (node.nodeName === fileNode) {
      const id = node.getAttribute('id');
      if (id) fileIds.add(String(id));
      return String(node.getAttribute('name') ?? '');
    }
    return String(node.getAttribute('latex') ?? '');
  };
  const visit = (node: unknown): void => {
    if (!(node instanceof Y.XmlElement)) return;
    const source = node.nodeName === 'image' ? String(node.getAttribute('src') ?? '') : '';
    const latex = node.getAttribute('latex');
    if (source.startsWith(attachmentScheme)) imageIds.add(source.slice(attachmentScheme.length));
    else if (latex) lines.push(String(latex));
    else if (textBlocks.has(node.nodeName)) lines.push(node.toArray().map(inline).join(''));
    else node.toArray().forEach(visit);
  };
  doc.getXmlFragment(noteFragment).toArray().forEach(visit);
  return { text: lines.join('\n'), imageIds: [...imageIds], fileIds: [...fileIds] };
}
