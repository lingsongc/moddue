// Notes open in the editor's sessions, on one device or on two that exchange versions as sync does.
import { getSchema, type JSONContent } from '@tiptap/core';
import { startBlockSession, readBlocks } from '../../src/shared/features/notes/editor/blockMerge';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';
import { openNoteSession, type NoteSession } from '../../src/shared/features/notes/editor/noteSession';
import { createNoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';
import { createNoteVersionStore } from '../../src/shared/sync/notes/noteVersionStore';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTestDriver } from './sqliteDriver';

export const noteSchema = getSchema(noteExtensions());
export const paragraph = (text: string): JSONContent => ({ type: 'paragraph', ...text && { content: [{ type: 'text', text }] } });
export const lines = (...texts: string[]): JSONContent => ({ type: 'doc', content: texts.map(paragraph) });
export const shown = ({ doc }: NoteSession) => readNoteText(doc).text;

/** Edits the note the way another block editor would, changing only the blocks that differ. */
export function write({ doc }: NoteSession, content: JSONContent): void {
  const fragment = doc.getXmlFragment(noteFragment);
  startBlockSession(fragment, noteSchema, readBlocks(fragment)).apply(content, () => {});
}

export async function noteDevice(start = Date.UTC(2026, 11, 23, 8)) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  await db.execute("UPDATE app_data SET id = 'dataset', generation = 1");
  const clock = { now: start };
  const text = createNoteTextStore(db, { now: () => clock.now });
  const versions = createNoteVersionStore(db, undefined, () => clock.now);
  const listeners = new Set<(noteId: string) => void>();
  const sessions: NoteSession[] = [];
  const announce = (noteId: string) => { for (const listener of listeners) listener(noteId); };
  return { db, clock, text, versions, announce,
    async open() {
      const session = await openNoteSession('n', { store: text, versions, saveDelay: 5, announce,
        onTextChange: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; } });
      sessions.push(session);
      return session;
    },
    history: () => versions.history('n'),
    /** Sends this device's versions, and its text saved as one, to the other. */
    async sendTo(other: { db: typeof db; versions: typeof versions; clock: typeof clock; announce: typeof announce }) {
      for (const session of sessions) await session.flush();
      await versions.capture('n', 'edit');
      for (const { id } of await db.query('SELECT id FROM note_versions WHERE uploaded = 0 ORDER BY rowid')) {
        const version = await versions.read(db, String(id));
        await other.db.transaction(tx => other.versions.receive(tx, version, other.clock.now));
        await db.transaction(tx => versions.acknowledge(tx, String(id)));
      }
      other.announce('n');
      // An open note reads the received text in the background.
      await new Promise(resolve => setTimeout(resolve, 20));
    } };
}
