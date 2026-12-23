import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupNotes } from '../helpers/notesSetup';

const note = { type: 'note', id: 'n' } as const;

async function setup() {
  const base = await setupNotes();
  const { folders, notes, files, pdf } = base;
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await notes.create({ id: 'n', moduleId: 'm', folderId: 'week', title: 'Lecture' });
  await files.add({ id: 'f', moduleId: 'm', filename: 'Slides.pdf', contents: pdf() });
  const count = async () => (await files.list()).files.find(file => file.attachment.id === 'f')?.links;
  return { ...base, count };
}

test('linking a file to a note shows it from both sides', async () => {
  const { links, count } = await setup();
  await links.link(note, 'f');
  assert.deepEqual(await links.filesOf(note), ['f']);
  assert.deepEqual(await links.sourcesOf('f'), [note]);
  assert.equal(await count(), 1);
  await links.unlink(note, 'f');
  assert.equal(await count(), 0);
});

test('a deleted note keeps its links for Restore', async () => {
  const { links, notes, count } = await setup();
  await links.link(note, 'f');
  await notes.remove('n');
  assert.equal(await count(), 0);
  await notes.restore('n');
  assert.deepEqual([await links.filesOf(note), await count()], [['f'], 1]);
});

test('a note in a deleted folder isn’t counted, and can’t be linked', async () => {
  const { links, folders, files, pdf, count } = await setup();
  await links.link(note, 'f');
  await files.add({ id: 'late', moduleId: 'm', filename: 'Late.pdf', contents: pdf() });
  await folders.remove('week');
  assert.equal(await count(), 0);
  assert.deepEqual(await links.sourcesOf('f'), []);
  await assert.rejects(links.link(note, 'late'), { name: 'RecordDeletedError' });
});
