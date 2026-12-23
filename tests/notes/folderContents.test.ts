import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWithin, folderContents, nameOf, shownItems, type ItemFilter } from '../../src/shared/features/notes/folderContents';
import type { Place } from '../../src/shared/sync/placement';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const { folders, notes, files, pdf } = await setupNotes();
  await folders.create({ id: 'week10', moduleId: 'm', parentFolderId: null, name: 'Week 10' });
  await folders.create({ id: 'week2', moduleId: 'm', parentFolderId: null, name: 'Week 2' });
  await folders.create({ id: 'slides', moduleId: 'm', parentFolderId: 'week2', name: 'Slides' });
  await notes.create({ id: 'plan', moduleId: 'm', folderId: null, title: 'Plan' });
  await notes.create({ id: 'summary', moduleId: 'm', folderId: 'week2', title: 'Summary' });
  await files.add({ id: 'outline', moduleId: 'm', filename: 'Outline.pdf', contents: pdf('a') });
  await files.add({ id: 'deck', moduleId: 'm', folderId: 'slides', filename: 'Deck.pdf', contents: pdf('b') });
  const library = async () => ({ placement: await folders.placement(), folders: await folders.list(), notes: await notes.list(), files: (await files.list()).files });
  const names = async (place: Place, filter: ItemFilter = { query: '', kinds: [] }) => shownItems(folderContents(place, await library()), filter).map(nameOf);
  return { folders, notes, files, library, names };
}
const top = { moduleId: 'm' };

test('subfolders come first, then notes by last edit, then files newest first', async () => {
  const { library, names } = await setup();
  assert.deepEqual(await names(top), ['Week 2', 'Week 10', 'Plan', 'Outline.pdf']);
  const all = await library();
  const contents = folderContents(top, all);
  const note = (title: string, editedAt: number) => ({ note: { ...all.notes[0].note, id: title, title }, editedAt });
  const file = (filename: string, createdAt: number) => ({ ...all.files[0], attachment: { ...all.files[0].attachment, filename }, createdAt });
  assert.deepEqual(shownItems({ ...contents, folders: [], notes: [note('Old', 1), note('New', 2)], files: [file('old.pdf', 1), file('new.pdf', 2)] },
    { query: '', kinds: [] }).map(nameOf), ['New', 'Old', 'new.pdf', 'old.pdf']);
});

test('the Notes filter shows only notes, and a search matches names of every kind', async () => {
  const { names } = await setup();
  assert.deepEqual(await names(top, { query: '', kinds: ['note'] }), ['Plan']);
  assert.deepEqual(await names(top, { query: '', kinds: ['pdf'] }), ['Outline.pdf']);
  assert.deepEqual(await names(top, { query: 'l', kinds: [] }), ['Plan', 'Outline.pdf']);
  assert.deepEqual(await names(top, { query: 'WEEK 1', kinds: [] }), ['Week 10']);
});

test('a folder shows only what is directly in it', async () => {
  const { names } = await setup();
  assert.deepEqual(await names({ moduleId: 'm', folderId: 'week2' }), ['Slides', 'Summary']);
  assert.deepEqual(await names({ moduleId: null }), []);
});

test('a folder’s count includes its notes and files, at any depth', async () => {
  const { library } = await setup();
  const all = await library();
  assert.equal(countWithin(top, all), 4);
  assert.equal(countWithin({ moduleId: 'm', folderId: 'week2' }, all), 2);
  assert.equal(countWithin({ moduleId: 'other' }, all), 0);
});
