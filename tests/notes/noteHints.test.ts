import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JSONContent } from '@tiptap/core';
import { findWords } from '../../src/shared/features/notes/editor/noteHints';
import { fileNode } from '../../src/shared/sync/notes/noteText';
import { noteSchema, paragraph } from '../helpers/openNotes';

const doc = (...content: JSONContent[]) => noteSchema.nodeFromJSON({ type: 'doc', content });
const foundText = (content: ReturnType<typeof doc>, ...words: string[]) => {
  const found = findWords(content, words);
  return found && content.textBetween(found.from, found.to);
};

test('the first of the words in the text is found, ignoring case', () => {
  const note = doc(paragraph('Nothing here'), paragraph('A Process holds memory'), paragraph('process again'));
  assert.equal(foundText(note, 'memory', 'process'), 'Process');
  assert.equal(foundText(note, 'absent'), null);
});

test('a word split by formatting is found whole', () => {
  const note = doc({ type: 'paragraph', content: [{ type: 'text', text: 'see mem' }, { type: 'text', text: 'ory', marks: [{ type: 'bold' }] }] });
  assert.equal(foundText(note, 'memory'), 'memory');
});

test('an equation’s LaTeX and a file’s name are found as the whole item', () => {
  const note = doc({ type: 'paragraph', content: [{ type: 'text', text: 'see ' }, { type: fileNode, attrs: { id: 'f', name: 'Week 3 slides.pdf' } }] },
    { type: 'blockMath', attrs: { latex: '\\frac{a}{b}' } });
  assert.deepEqual(findWords(note, ['slides']), { from: 5, to: 6 });
  const equation = findWords(note, ['frac'])!;
  assert.equal(note.nodeAt(equation.from)?.type.name, 'blockMath');
});

test('letters that change length when compared keep their places', () => {
  assert.equal(foundText(doc(paragraph('eﬃcient cache')), 'cache'), 'cache');
});

test('an accented letter stored as a letter and an accent is found whole, and later words keep their places', () => {
  const note = doc(paragraph('Le cafe\u0301 ouvre to\u0302t'));
  assert.equal(foundText(note, 'caf\u00e9'), 'cafe\u0301');
  assert.equal(foundText(note, 'ouvre'), 'ouvre');
});
