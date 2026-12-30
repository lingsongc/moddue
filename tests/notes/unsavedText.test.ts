import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNoteMarkdown } from '../../src/shared/features/notes/editor/noteMarkdown';
import { startMarkdownSession } from '../../src/shared/features/notes/editor/markdownSession';
import { keepUnsaved, recoverUnsaved } from '../../src/shared/features/notes/data-access/unsavedText';
import { lines, noteDevice, shown, write } from '../helpers/openNotes';

function memoryStorage() {
  const items = new Map<string, string>();
  return { items, get length() { return items.size; }, key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); } };
}

test('text typed just before the page closed is there when the app opens again, also from Markdown', async () => {
  const device = await noteDevice(), storage = memoryStorage();
  const session = await device.open();
  write(session, lines('one'));
  await session.flush();
  const editing = await startMarkdownSession({ session, markdown: createNoteMarkdown() });
  assert.ok(editing.status === 'open');
  editing.update('one\n\nlast words');
  keepUnsaved('n', session.unsaved(), 1, storage);
  assert.deepEqual(await recoverUnsaved(device.text, storage), ['n']);
  assert.equal(shown(await device.open()), 'one\nlast words');
  assert.equal(storage.length, 0);
});

test('nothing is kept once the text was saved, and keeping text that was also saved doesn’t repeat it', async () => {
  const device = await noteDevice(), storage = memoryStorage();
  const session = await device.open();
  keepUnsaved('n', session.unsaved(), 1, storage);
  assert.equal(storage.length, 0);
  write(session, lines('one'));
  const kept = keepUnsaved('n', session.unsaved(), 1, storage);
  await session.flush();
  await recoverUnsaved(device.text, storage);
  assert.equal(shown(await device.open()), 'one');
  kept.forget();
  assert.equal(storage.length, 0);
});

test('damaged kept text is dropped, and text that can’t be saved yet stays for next time', async () => {
  const device = await noteDevice(), storage = memoryStorage();
  const session = await device.open();
  write(session, lines('one'));
  storage.setItem('moddue:unsaved-note-text:bad', '{"noteId":"n"');
  storage.setItem('other', 'kept');
  keepUnsaved('n', session.unsaved(), 1, storage);
  await assert.rejects(recoverUnsaved({ append: async () => { throw new Error('disk'); } }, storage));
  assert.equal(storage.length, 2);
  assert.deepEqual(await recoverUnsaved(device.text, storage), ['n']);
  assert.deepEqual([...storage.items.keys()], ['other']);
});
