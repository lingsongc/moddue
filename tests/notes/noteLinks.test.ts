import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { noteFragment } from '../../src/shared/sync/notes/noteText';
import { docOf, element, noteUpdate } from '../helpers/noteDocs';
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

test('a file in a note’s text is linked for as long as it is there, and counts once beside a link record', async () => {
  const { links, count, text } = await setup();
  const doc = docOf(noteUpdate(element('paragraph', ['See ', element('file', [], { id: 'f', name: 'Slides.pdf' })])));
  await text.append('n', Y.encodeStateAsUpdateV2(doc), 2);
  assert.deepEqual([await links.sourcesOf('f'), await links.notesHolding('f'), await count()], [[note], ['n'], 1]);
  assert.deepEqual(await links.filesOf(note), []);
  await links.link(note, 'f');
  assert.equal(await count(), 1);
  await links.unlink(note, 'f');
  assert.equal(await count(), 1);

  const undo = new Y.UndoManager(doc.getXmlFragment(noteFragment));
  const save = async (change: () => void) => {
    const before = Y.encodeStateVector(doc);
    change();
    await text.append('n', Y.encodeStateAsUpdateV2(doc, before), 2);
  };
  await save(() => (doc.getXmlFragment(noteFragment).get(0) as Y.XmlElement).delete(1, 1));
  assert.deepEqual([await links.sourcesOf('f'), await links.notesHolding('f'), await count()], [[], [], 0]);
  await save(() => { undo.undo(); });
  assert.deepEqual([await links.sourcesOf('f'), await count()], [[note], 1]);
});

test('a file in the text of a deleted note isn’t counted until the note is restored', async () => {
  const { links, notes, count, text } = await setup();
  await text.append('n', noteUpdate(element('paragraph', [element('file', [], { id: 'f', name: 'Slides.pdf' })])), 2);
  await notes.remove('n');
  assert.deepEqual([await links.sourcesOf('f'), await count()], [[], 0]);
  await notes.restore('n');
  assert.equal(await count(), 1);
});
