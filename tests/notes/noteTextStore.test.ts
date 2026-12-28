import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';
import { createNoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { docOf, element, noteUpdate, paragraphUpdate, textOf } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  const waiting = async () => {
    const [row] = await base.db.query("SELECT local_edits, uploaded_edits, upload_now FROM note_bodies WHERE note_id = 'n'");
    return row && { waiting: Number(row.local_edits) > Number(row.uploaded_edits), now: Number(row.upload_now) === 1 };
  };
  const rows = async () => Number((await base.db.query('SELECT COUNT(*) AS n FROM note_updates'))[0].n);
  return { ...base, waiting, rows };
}
// Captures what one change to a document adds.
function changeTo(doc: Y.Doc, change: (text: Y.XmlText) => void): Uint8Array {
  const before = Y.encodeStateVector(doc);
  const updates: Uint8Array[] = [];
  const listen = (update: Uint8Array) => updates.push(update);
  doc.on('updateV2', listen);
  doc.transact(() => change((doc.getXmlFragment(noteFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText));
  doc.off('updateV2', listen);
  return updates[0] ?? Y.encodeStateAsUpdateV2(doc, before);
}

test('appended edits load back as the same text', async () => {
  const { text } = await setup();
  assert.equal((await text.load('n')).update, null);
  const first = paragraphUpdate('Hello');
  const doc = docOf(first);
  await text.append('n', first, 1);
  await text.append('n', changeTo(doc, content => content.insert(5, ' world')), 1);
  const saved = await text.load('n');
  assert.equal(textOf(saved.update), 'Hello world');
  assert.equal(saved.contentVersion, 1);
});

test('edits from two tabs both load', async () => {
  const { text } = await setup();
  const first = paragraphUpdate('Hello');
  await text.append('n', first, 1);
  await text.append('n', changeTo(docOf(first), content => content.insert(5, '!')), 1);
  await text.append('n', changeTo(docOf(first), content => content.insert(0, 'Oh ')), 1);
  assert.equal(textOf((await text.load('n')).update), 'Oh Hello!');
});

test('a deletion on its own is saved and waits to upload', async () => {
  const { db, text, waiting } = await setup();
  const first = paragraphUpdate('Hello');
  await text.append('n', first, 1);
  await db.execute('UPDATE note_bodies SET uploaded_edits = local_edits');
  assert.equal((await waiting()).waiting, false);
  await text.append('n', changeTo(docOf(first), content => content.delete(4, 1)), 1);
  assert.equal((await waiting()).waiting, true);
  assert.equal(textOf((await text.load('n')).update), 'Hell');
});

test('compacting keeps the text and what is waiting', async () => {
  const { text, waiting, rows } = await setup();
  const first = paragraphUpdate('Hello');
  const doc = docOf(first);
  await text.append('n', first, 1);
  await text.append('n', changeTo(doc, content => content.delete(0, 1)), 1);
  await text.append('n', changeTo(doc, content => content.insert(0, 'J')), 1);
  await text.append('other', paragraphUpdate('Untouched'), 1);
  await text.compact('n');
  assert.equal(await rows(), 2);
  assert.equal(textOf((await text.load('n')).update), 'Jello');
  assert.equal(textOf((await text.load('other')).update), 'Untouched');
  assert.equal((await waiting()).waiting, true);
});

test('a tab that last read before compacting still catches up', async () => {
  const { text } = await setup();
  const first = paragraphUpdate('Hello');
  const doc = docOf(first);
  await text.append('n', first, 1);
  const { seq } = await text.load('n');
  await text.append('n', changeTo(doc, content => content.insert(5, '!')), 1);
  await text.compact('n');
  const reader = docOf(first);
  const later = await text.since('n', seq);
  Y.applyUpdateV2(reader, later.update!);
  assert.equal(readNoteText(reader).text, 'Hello!');
  assert.equal((await text.since('n', later.seq)).update, null);
});

test('text saved in very many edits is compacted when loaded', async () => {
  const { text, rows } = await setup();
  const first = paragraphUpdate('');
  const doc = docOf(first);
  await text.append('n', first, 1);
  for (let index = 0; index < 220; index++) await text.append('n', changeTo(doc, content => content.insert(index, 'a')), 1);
  assert.equal(textOf((await text.load('n')).update), 'a'.repeat(220));
  assert.equal(await rows(), 1);
});

test('text is kept for a note whose record hasn’t arrived', async () => {
  const { text, notes } = await setup();
  await text.append('n', paragraphUpdate('Early'), 1);
  assert.equal(await notes.load('n'), null);
  await notes.create({ id: 'n', moduleId: 'm', folderId: null, title: '' });
  assert.equal(textOf((await text.load('n')).update), 'Early');
});

test('another dataset’s text is never read', async () => {
  const { db, text, scope } = await setup();
  await text.append('n', paragraphUpdate('Mine'), 1);
  const later = createNoteTextStore(db, { scope: async () => ({ ...scope, generation: 2 }) });
  assert.equal((await later.load('n')).update, null);
});

test('releasing asks for an upload only while something is waiting', async () => {
  const { db, text, waiting } = await setup();
  await text.append('n', paragraphUpdate('Hello'), 1);
  await db.execute('UPDATE note_bodies SET uploaded_edits = local_edits');
  await text.release('n');
  assert.equal((await waiting()).now, false);
  await text.append('n', paragraphUpdate('More'), 1);
  await text.release('n');
  assert.equal((await waiting()).now, true);
});

test('plain text, image IDs and file IDs are read from headings, lists, tables and code', () => {
  const item = (text: string) => element('listItem', [element('paragraph', [text])]);
  const cell = (text: string) => element('tableCell', [element('paragraph', [text])]);
  const doc = docOf(noteUpdate(
    element('heading', ['Week 1']),
    element('bulletList', [item('One'), item('Two')]),
    element('table', [element('tableRow', [cell('A'), cell('B')])]),
    element('codeBlock', ['let x = 1']),
    element('image', [], { src: 'attachment:picture' }),
    element('image', [], { src: 'https://example.com/a.png' }),
    element('paragraph', ['Up', element('hardBreak'), 'down ', element('inlineMath', [], { latex: 'x^2' }), ' in ', element('file', [], { id: 'slides', name: 'Slides.pdf' })]),
  ));
  assert.deepEqual(readNoteText(doc), { text: 'Week 1\nOne\nTwo\nA\nB\nlet x = 1\nUp\ndown x^2 in Slides.pdf', imageIds: ['picture'], fileIds: ['slides'] });
});
