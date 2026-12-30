import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import * as Y from 'yjs';
import { getSchema } from '@tiptap/core';
import { initProseMirrorDoc } from '@tiptap/y-tiptap';
import { noteContentVersion, noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';
import { openNoteSession, type NoteSession } from '../../src/shared/features/notes/editor/noteSession';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';
import type { NoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { createNoteVersionStore } from '../../src/shared/sync/notes/noteVersionStore';
import { element, noteUpdate, paragraphUpdate, textOf } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  const listeners = new Set<(noteId: string) => void>();
  const calls = { appends: 0, fail: false };
  const store: NoteTextStore = { ...base.text, append: async (...args) => {
    if (calls.fail) throw new Error('disk');
    calls.appends++;
    await base.text.append(...args);
  } };
  const announce = (noteId: string) => { for (const listener of listeners) listener(noteId); };
  const open = () => openNoteSession('n', { store, versions: createNoteVersionStore(base.db), saveDelay: 10, announce,
    onTextChange: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; } });
  const saved = async () => textOf((await base.text.load('n')).update);
  const edits = async () => (await base.db.query('SELECT local_edits, upload_now FROM note_bodies'))[0];
  return { ...base, calls, announce, open, saved, edits };
}
const type = ({ doc }: NoteSession, text: string) => {
  const blocks = doc.getXmlFragment(noteFragment);
  blocks.insert(blocks.length, [element('paragraph', [text])]);
};
const shown = ({ doc }: NoteSession) => readNoteText(doc).text;
const until = async (ready: () => boolean) => { for (let index = 0; index < 100 && !ready(); index++) await wait(10); assert.ok(ready()); };

test('typing is saved shortly after it stops', async () => {
  const { open, saved, calls } = await setup();
  const session = await open();
  type(session, 'one');
  type(session, 'two');
  assert.equal(session.getState().save, 'saving');
  await until(() => session.getState().save === 'saved');
  assert.equal(await saved(), 'one\ntwo');
  assert.equal(calls.appends, 1);
});

test('closing saves the last edit at once', async () => {
  const { open, saved } = await setup();
  const session = await open();
  type(session, 'last words');
  await session.close();
  assert.equal(await saved(), 'last words');
});

test('two open sessions on one note end up with both edits, also after reloading', async () => {
  const { open } = await setup();
  const [left, right] = [await open(), await open()];
  type(left, 'left');
  type(right, 'right');
  await until(() => [left, right].every(session => shown(session).includes('left') && shown(session).includes('right')));
  assert.equal(shown(left), shown(right));
  const expected = shown(left);
  await Promise.all([left.close(), right.close()]);
  assert.equal(shown(await open()), expected);
});

test('received text appears without being saved again', async () => {
  const { open, text, announce, calls } = await setup();
  const session = await open();
  await text.append('n', paragraphUpdate('from elsewhere'), 1);
  announce('n');
  await until(() => shown(session) === 'from elsewhere');
  await session.close();
  assert.equal(calls.appends, 0);
});

test('a failed save keeps the edit, says so, and Try again saves it once', async () => {
  const { open, saved, calls } = await setup();
  const session = await open();
  calls.fail = true;
  type(session, 'kept');
  await until(() => session.getState().save === 'failed');
  assert.equal(shown(session), 'kept');
  calls.fail = false;
  await session.retry();
  assert.equal(session.getState().save, 'saved');
  assert.equal(await saved(), 'kept');
  assert.equal(calls.appends, 1);
});

test('closing says when the last edits couldn’t be saved', async () => {
  const { open, calls } = await setup();
  const session = await open();
  calls.fail = true;
  type(session, 'lost');
  await assert.rejects(session.close());
});

test('opening a note writes nothing', async () => {
  const { open, text, calls, edits } = await setup();
  await text.append('n', paragraphUpdate('there'), 1);
  const before = await edits();
  const session = await open();
  initProseMirrorDoc(session.doc.getXmlFragment(noteFragment), getSchema(noteExtensions()));
  await session.close();
  assert.equal(calls.appends, 0);
  assert.equal((await edits()).local_edits, before.local_edits);
});

const newer = noteUpdate(element('paragraph', ['known']), element('hologram', ['from the future']));
const hologram = async (load: () => Promise<{ update: Uint8Array | null }>) => {
  const doc = new Y.Doc();
  Y.applyUpdateV2(doc, (await load()).update!);
  return doc.getXmlFragment(noteFragment).toString().includes('hologram');
};

test('a note with newer content is read-only, and rendering it with this version’s schema leaves the saved text unchanged', async () => {
  const { open, text, calls } = await setup();
  await text.append('n', newer, noteContentVersion + 1);
  const session = await open();
  assert.equal(session.getState().readOnly, true);
  initProseMirrorDoc(session.doc.getXmlFragment(noteFragment), getSchema(noteExtensions()));
  type(session, 'ignored');
  await session.close();
  assert.equal(calls.appends, 0);
  assert.equal(await hologram(() => text.load('n')), true);
});

test('newer content that arrives while a note is open makes it read-only and keeps what was typed', async () => {
  const { open, text, announce } = await setup();
  const session = await open();
  type(session, 'mine');
  await text.append('n', newer, noteContentVersion + 1);
  announce('n');
  await until(() => session.getState().readOnly);
  assert.equal(shown(session), 'mine');
  await session.close();
  const saved = await text.load('n');
  assert.equal(await hologram(async () => saved), true);
  assert.match(textOf(saved.update), /mine/);
});

test('closing releases the note for upload only if something is waiting', async () => {
  const { open, db, text, edits } = await setup();
  await text.append('n', paragraphUpdate('there'), 1);
  await db.execute('UPDATE note_bodies SET uploaded_edits = local_edits');
  await (await open()).close();
  assert.equal((await edits()).upload_now, 0);
  const session = await open();
  type(session, 'more');
  await session.close();
  assert.equal((await edits()).upload_now, 1);
});
