// Goes back to a saved version by adding its text as a new edit, after saving the text it replaces as a version. Text from
// other devices that arrives meanwhile is kept, in the note or as another version.
import type { Schema } from '@tiptap/pm/model';
import * as Y from 'yjs';
import { noteFragment } from '../../../sync/notes/noteText';
import type { NoteVersion } from '../../../sync/notes/noteVersionFile';
import { readBlocks, startBlockSession } from './blockMerge';
import { noteContentVersion } from './noteExtensions';
import type { NoteSession } from './noteSession';

/** Newer versions of Moddue can save content this one would drop. */
export const canRestore = (version: { contentVersion: number }) => version.contentVersion <= noteContentVersion;

/** undo takes back only the restore, not what was typed after it. keptChanges is false when the restore replaced text from another
 *  device and no version of that text could be saved. */
export async function restoreVersion(session: NoteSession, version: NoteVersion, schema: Schema): Promise<{ undo(): void; keptChanges: boolean }> {
  if (!canRestore(version)) throw new Error('This version has newer content');
  const content = readVersion(version);
  const fragment = session.doc.getXmlFragment(noteFragment);
  // Started before saving, so text that arrives during it counts as someone else's.
  const blocks = startBlockSession(fragment, schema, readBlocks(fragment), version);
  await session.saveVersion('before-restore');
  if (session.doc.isDestroyed || session.getState().readOnly) throw new Error('The note can’t be edited now');

  const undoing = new Y.UndoManager(fragment, { trackedOrigins: new Set([version]), captureTimeout: 0 });
  let keeping = Promise.resolve(true);
  blocks.apply(content, () => { keeping = session.saveVersion('before-merge').then(() => true, () => false); });
  // The restore is already in the note; if saving fails, the note says so and tries again.
  await session.flush().catch(() => {});
  const keptChanges = await keeping;
  return { keptChanges, undo: () => { if (!session.doc.isDestroyed && !session.getState().readOnly) undoing.undo(); } };
}

/** The version's text in a document of its own, which can be shown without changing the note. */
export function versionDoc({ state }: NoteVersion): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdateV2(doc, state);
  return doc;
}

function readVersion(version: NoteVersion) {
  const doc = versionDoc(version);
  try {
    const content = readBlocks(doc.getXmlFragment(noteFragment));
    return content.content?.length ? content : { type: 'doc', content: [{ type: 'paragraph' }] };
  } finally {
    doc.destroy();
  }
}
