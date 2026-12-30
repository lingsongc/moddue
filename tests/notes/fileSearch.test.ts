import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { findFiles, isSearching } from '../../src/shared/features/notes/editor/fileSearch';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';
import { insertFiles, replaceWithFile } from '../../src/shared/features/notes/editor/noteInsertion';

const schema = getSchema(noteExtensions());
const file = { id: 'f', filename: 'Slides.pdf' };
const state = (...content: JSONContent[]) => EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content }) });
const text = (type: string, value: string): JSONContent => ({ type, content: [{ type: 'text', text: value }] });
const shown = ({ doc }: { doc: EditorState['doc'] }) => {
  doc.check();
  return doc.children.map(block => `${block.type.name}: ${block.children.map(node => node.text ?? `<${node.attrs.name}>`).join('')}`);
};

test('a file search lists the note’s own module first, then by name, matching every word', () => {
  const files = [['Zebra notes.pdf', 'm'], ['Lecture 10.pdf', 'm'], ['Lecture 2.pdf', 'm'], ['A lecture.pdf', null], ['Lecture 1.pdf', 'other']]
    .map(([filename, moduleId]) => ({ attachment: { filename: filename!, moduleId } }));
  const names = (query: string) => findFiles(files, 'm', query).map(item => item.attachment.filename);
  assert.deepEqual(names(''), ['Lecture 2.pdf', 'Lecture 10.pdf', 'Zebra notes.pdf', 'A lecture.pdf', 'Lecture 1.pdf']);
  assert.deepEqual(names('LECTURE 1'), ['Lecture 10.pdf', 'Lecture 1.pdf']);
  assert.deepEqual(names('nothing'), []);
});

test('an @ in ordinary text isn’t taken for a search', () => {
  assert.equal(isSearching('', 0), true);
  assert.equal(isSearching('slides', 0), true);
  assert.equal(isSearching('lecture 3', 1), true);
  assert.equal(isSearching(' 5pm', 1), false);
  assert.equal(isSearching('sam about it', 0), false);
});

test('choosing a file replaces the search, leaving one space after it', () => {
  const at = { from: 5, to: 9 };
  const alone = replaceWithFile(state(text('paragraph', 'See @sli')), at, file);
  assert.deepEqual(shown(alone), ['paragraph: See <Slides.pdf> ']);
  assert.equal(alone.selection.from, 7);
  const before = replaceWithFile(state(text('paragraph', 'See @sli now')), at, file);
  assert.deepEqual(shown(before), ['paragraph: See <Slides.pdf> now']);
  assert.equal(before.selection.from, 7);
});

test('uploaded files go in the text, and below code, which can’t hold them', () => {
  assert.deepEqual(shown(insertFiles(state(text('paragraph', 'See')), 4, [file, { id: 'g', filename: 'Lab.pdf' }])), ['paragraph: See <Slides.pdf> <Lab.pdf> ']);
  assert.deepEqual(shown(insertFiles(state(text('codeBlock', 'let a')), 3, [file])).slice(0, 2), ['codeBlock: let a', 'paragraph: <Slides.pdf> ']);
});
