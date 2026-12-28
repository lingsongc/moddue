import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folderContents, nameOf, searchedContents, shownItems, type ItemKind } from '../../src/shared/features/notes/folderContents';
import { excerptOf, markName, searchText, searchWords, type MarkedPart } from '../../src/shared/features/notes/noteSearch';
import { locationName } from '../../src/shared/features/notes/useNotes';
import type { Place } from '../../src/shared/sync/placement';
import { element, noteUpdate, paragraphUpdate } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  const { folders, notes, files, text } = base;
  const add = async (id: string, title: string, body: string | null, place: Place = { moduleId: null }) => {
    await notes.create({ id, title, moduleId: place.moduleId, folderId: place.folderId ?? null });
    if (body !== null) await text.append(id, paragraphUpdate(body), 1);
  };
  const library = async () => ({ placement: await folders.placement(), folders: await folders.list(), notes: await notes.list(), files: (await files.list()).files,
    modules: (await files.list()).modules });
  const search = async (query: string, { within, kinds = [] }: { within?: Place; kinds?: ItemKind[] } = {}) => {
    const all = await library();
    const places = within ? [within] : [{ moduleId: null }, ...all.modules.map(module => ({ moduleId: module.id }))];
    const texts = new Map([...await notes.texts()].map(([id, body]) => [id, searchText(body)]));
    return shownItems(searchedContents(places, all), { query, kinds }, texts).map(nameOf);
  };
  return { ...base, add, library, search };
}
const marked = (parts: MarkedPart[] | null) => parts?.map(part => part.isMatch ? `[${part.text}]` : part.text).join('') ?? null;
const excerpt = (text: string, query: string) => marked(excerptOf(searchText(text), searchWords(query)));

test('a note is found by a word in its text or title, titles first', async () => {
  const { add, search } = await setup();
  await add('a', 'Graphs', 'Nothing here');
  await add('b', 'Week 3', 'Shortest paths in graphs');
  await add('c', 'Week 4', null);
  assert.deepEqual(await search('GRAPH'), ['Graphs', 'Week 3']);
  assert.deepEqual((await search('week')).sort(), ['Week 3', 'Week 4']);
});

test('every word must match, in the title and text together', async () => {
  const { add, search } = await setup();
  await add('a', 'Week 3', 'Shortest paths');
  assert.deepEqual(await search('paths  week'), ['Week 3']);
  assert.deepEqual(await search('paths trees'), []);
});

test('%, _ and quotes are ordinary characters', async () => {
  const { add, search } = await setup();
  await add('a', 'Marks', '50% of the grade');
  await add('b', 'Names', `snake_case and "quotes" aren't special`);
  assert.deepEqual(await search('50%'), ['Marks']);
  assert.deepEqual(await search('%'), ['Marks']);
  assert.deepEqual(await search('e_c'), ['Names']);
  assert.deepEqual(await search(`"quotes" aren't`), ['Names']);
});

test('Chinese text, accented capitals and joined letters are found', async () => {
  const { add, search } = await setup();
  await add('a', '数据结构', '最短路径算法');
  await add('b', 'French', 'ÉCOLE');
  await add('c', 'Copied from a PDF', 'the ﬁnal exam');
  assert.deepEqual(await search('路径'), ['数据结构']);
  assert.deepEqual(await search('école'), ['French']);
  assert.deepEqual(await search('final'), ['Copied from a PDF']);
});

test('edited and deleted text is searched as it is now, and deleted notes aren’t found', async () => {
  const { add, search, notes, text } = await setup();
  await add('a', 'Note', 'first');
  assert.deepEqual(await search('first'), ['Note']);
  await text.append('a', paragraphUpdate('received'), 1);
  assert.deepEqual(await search('received'), ['Note']);
  await notes.remove('a');
  assert.deepEqual(await search('first'), []);
});

test('equations are found by their source, and files placed in the text by name', async () => {
  const { add, search, text } = await setup();
  await add('a', 'Maths', null);
  await text.append('a', noteUpdate(element('paragraph', [element('inlineMath', [], { latex: 'x+\\pi' }), element('file', [], { id: 'f', name: 'Slides.pdf' })])), 2);
  assert.deepEqual(await search('\\pi'), ['Maths']);
  assert.deepEqual(await search('slides'), ['Maths']);
});

test('one damaged note doesn’t stop the others from being searched', async () => {
  const { add, search, db } = await setup();
  await add('a', 'Broken', 'words');
  await add('b', 'Whole', 'words');
  await db.execute("UPDATE note_updates SET body = 'AAAA' WHERE note_id = 'a'");
  assert.deepEqual(await search('words'), ['Whole']);
});

test('a folder’s search covers the folders inside it only, and says where each result is', async () => {
  const { add, search, folders, files, pdf, library } = await setup();
  await folders.create({ id: 'w3', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await folders.create({ id: 'lab', moduleId: 'm', parentFolderId: 'w3', name: 'Lab' });
  await add('top', 'Top sorting', null, { moduleId: 'm' });
  await add('deep', 'Deep', 'sorting', { moduleId: 'm', folderId: 'lab' });
  await add('elsewhere', 'Other sorting', null, { moduleId: 'other' });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'lab', filename: 'Sorting.pdf', contents: pdf() });
  assert.deepEqual(await search('sorting', { within: { moduleId: 'm', folderId: 'w3' } }), ['Deep', 'Sorting.pdf']);
  assert.deepEqual((await search('sorting', { within: { moduleId: 'm' } })).sort(), ['Deep', 'Sorting.pdf', 'Top sorting']);
  assert.deepEqual((await search('sorting')).sort(), ['Deep', 'Other sorting', 'Sorting.pdf', 'Top sorting']);
  assert.deepEqual(await search('sorting', { kinds: ['pdf'] }), ['Sorting.pdf']);
  assert.deepEqual(folderContents({ moduleId: 'm' }, await library()).notes.map(item => item.note.id), ['top']);
  const all = await library();
  const deep = { moduleId: 'm', folderId: 'lab' };
  assert.equal(locationName(deep, all, null), 'm › Week 3 › Lab');
  assert.equal(locationName(deep, all, { moduleId: 'm' }), 'Week 3 › Lab');
  assert.equal(locationName(deep, all, deep), null);
  assert.equal(locationName({ moduleId: null }, all, null), 'General');
});

test('an excerpt shows the words found as written, near the start of what is shown', () => {
  assert.equal(excerpt('Trees and Graphs\nare  graphs', 'graphs'), 'Trees and [Graphs] are [graphs]');
  assert.equal(excerpt('Trees', 'graphs'), null);
  const long = excerpt(`${'before '.repeat(40)}needle ${'after '.repeat(40)}`, 'needle')!;
  assert.match(long, /^…before .*\[needle\] after .*…$/);
  assert.ok(long.length < 120);
});

test('a name is shown whole with the words found marked', () => {
  const name = 'A very long title '.repeat(10) + 'about Graphs';
  assert.equal(marked(markName(name, searchWords('graph'))), name.replace('Graph', '[Graph]'));
  assert.equal(marked(markName('Trees', searchWords('graph'))), 'Trees');
});

test('an excerpt marks the right letters when folding changes the text’s length', () => {
  assert.equal(excerpt('İ ﬁrst ﬁnal', 'final'), 'İ ﬁrst [ﬁnal]');
  assert.equal(excerpt('area = 10² cm', '10'), 'area = [10]² cm');
  assert.equal(excerpt('abab aba', 'ab aba'), '[abab] [aba]');
  assert.doesNotMatch(excerpt(`${'😀'.repeat(61)}x${'😀'.repeat(61)}`, 'x')!, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
});
