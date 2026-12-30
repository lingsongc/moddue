import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JSONContent } from '@tiptap/core';
import { getSchema } from '@tiptap/core';
import { prosemirrorJSONToYDoc } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { readBlocks, startBlockSession } from '../../src/shared/features/notes/editor/blockMerge';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';
import { mergeWords } from '../../src/shared/features/notes/editor/textDiff';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';

const schema = getSchema(noteExtensions());
const bold = (text: string): JSONContent => ({ type: 'text', text, marks: [{ type: 'bold' }] });
const p = (...content: (string | JSONContent)[]): JSONContent => ({ type: 'paragraph',
  ...content.length && { content: content.map(part => typeof part === 'string' ? { type: 'text', text: part } : part) } });
const doc = (...content: (string | JSONContent)[]): JSONContent => ({ type: 'doc', content: content.map(block => typeof block === 'string' ? p(block) : block) });

// A note open here while another device holds a copy of its own; exchange brings each side's edits to the other.
function setup(...content: (string | JSONContent)[]) {
  const here = new Y.Doc(), there = new Y.Doc();
  const update = content.length ? Y.encodeStateAsUpdateV2(prosemirrorJSONToYDoc(schema, doc(...content), noteFragment)) : Y.encodeStateAsUpdateV2(new Y.Doc());
  for (const side of [here, there]) Y.applyUpdateV2(side, update);
  const open = (side: Y.Doc, base?: JSONContent) => startBlockSession(side.getXmlFragment(noteFragment), schema, base ?? readBlocks(side.getXmlFragment(noteFragment)));
  const saved: string[] = [];
  return { here, there, open, saved, keep: () => { saved.push(shown(here)); },
    exchange() {
      const [mine, theirs] = [here, there].map(side => Y.encodeStateAsUpdateV2(side));
      Y.applyUpdateV2(here, theirs);
      Y.applyUpdateV2(there, mine);
    } };
}
const shown = (side: Y.Doc) => readNoteText(side).text;
const blocks = (side: Y.Doc) => side.getXmlFragment(noteFragment);
const textIn = (side: Y.Doc, index: number) => (blocks(side).get(index) as Y.XmlElement).get(0) as Y.XmlText;
const never = () => assert.fail('nothing was overwritten');

test('an edit to one block leaves another device’s edit to a different block', () => {
  const { here, there, open, exchange } = setup('one', 'two', 'three');
  const session = open(here);
  textIn(there, 2).insert(5, ' changed');
  exchange();
  session.apply(doc('one', 'two edited', 'three'), never);
  assert.equal(shown(here), 'one\ntwo edited\nthree changed');
});

test('both changing one paragraph keeps the applied text and calls beforeOverwrite first', () => {
  const { here, there, open, exchange, saved, keep } = setup('the red cat');
  const session = open(here);
  textIn(there, 0).delete(4, 3);
  textIn(there, 0).insert(4, 'blue');
  exchange();
  session.apply(doc('the green cat'), keep);
  assert.equal(shown(here), 'the green cat');
  assert.deepEqual(saved, ['the blue cat']);
});

test('different words changed in one paragraph are both kept, also by a later edit, and the text is saved once', () => {
  const { here, there, open, exchange, saved, keep } = setup('the red cat sat down');
  const session = open(here);
  textIn(there, 0).delete(4, 3);
  textIn(there, 0).insert(4, 'blue');
  exchange();
  session.apply(doc('the red cat stood down'), keep);
  assert.equal(shown(here), 'the blue cat stood down');
  session.apply(doc('the red cat stood up'), keep);
  assert.equal(shown(here), 'the blue cat stood up');
  assert.equal(saved.length, 1);
});

test('edits at both ends of a long paragraph keep another device’s edit in the middle', () => {
  const words = Array.from({ length: 1_100 }, (_, index) => `word${index}`);
  const withWords = (changes: Record<number, string>) => words.map((word, index) => changes[index] ?? word).join(' ');
  const { here, there, open, exchange } = setup(words.join(' '));
  const session = open(here);
  open(there).apply(doc(withWords({ 550: 'theirs' })), never);
  exchange();
  session.apply(doc(withWords({ 0: 'first', 1_099: 'last' })), () => {});
  assert.equal(shown(here), withWords({ 0: 'first', 550: 'theirs', 1_099: 'last' }));
});

test('a block added elsewhere stays when its neighbour is edited', () => {
  const { here, there, open, exchange } = setup('one', 'two');
  const session = open(here);
  open(there).apply(doc('one', 'between', 'two'), never);
  exchange();
  session.apply(doc('one', { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'two' }] }), never);
  assert.equal(shown(here), 'one\nbetween\ntwo');
});

test('a block deleted elsewhere but edited here comes back edited', () => {
  const { here, there, open, exchange } = setup('one', 'two', 'three');
  const session = open(here);
  blocks(there).delete(1, 1);
  exchange();
  session.apply(doc('one', 'two edited', 'three'), never);
  assert.equal(shown(here), 'one\ntwo edited\nthree');
});

test('a block edited elsewhere but deleted here is saved before it goes', () => {
  const { here, there, open, exchange, saved, keep } = setup('one', 'two');
  const session = open(here);
  textIn(there, 1).insert(3, ' changed');
  exchange();
  session.apply(doc('one'), keep);
  assert.equal(shown(here), 'one');
  assert.deepEqual(saved, ['one\ntwo changed']);
});

test('reordering loses nothing', () => {
  const { here, open } = setup('one', 'two', 'three', 'four');
  open(here).apply(doc('four', 'two', 'one', 'three'), never);
  assert.equal(shown(here), 'four\ntwo\none\nthree');
});

test('splitting, joining and formatting paragraphs gives the applied content', () => {
  const { here, open } = setup('one two three four', 'five', p('six ', bold('seven')));
  const session = open(here);
  for (const next of [doc('one two', 'three four', 'five', p('six ', bold('seven'))), doc('one two three four five', 'six seven'),
    doc(p('one ', bold('two'), ' three'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('six')] }] }), doc(p())]) {
    session.apply(next, never);
    assert.deepEqual(schema.nodeFromJSON(readBlocks(blocks(here))).toJSON(), schema.nodeFromJSON(next).toJSON());
  }
});

test('applying the same content changes nothing', () => {
  const { here, open } = setup('one', { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'two' }] }, p());
  const session = open(here);
  here.on('updateV2', () => assert.fail('the document changed'));
  session.apply(readBlocks(blocks(here)), never);
});

test('an untouched block that differs in base is left exactly as it was', () => {
  const { here, open } = setup(p('a', bold(' b')), 'two');
  const session = open(here, doc(p('a ', bold('b')), 'two'));
  const before = blocks(here).get(0).toString();
  session.apply(doc(p('a ', bold('b')), 'two edited'), never);
  assert.equal(blocks(here).get(0).toString(), before);
  assert.equal(shown(here), 'a b\ntwo edited');
});

test('an empty note takes its first text, and stays as it was when nothing is added', () => {
  const { here, open } = setup();
  const session = open(here, doc(p()));
  session.apply(doc(p()), never);
  assert.equal(blocks(here).length, 0);
  session.apply(doc('first', 'second'), never);
  assert.equal(shown(here), 'first\nsecond');
});

test('two devices applying different edits end up the same', () => {
  const { here, there, open, exchange } = setup('one two three', 'four', 'five');
  const [left, right] = [open(here), open(there)];
  left.apply(doc('one 2 three', 'five'), never);
  right.apply(doc('one two 3', 'four', 'new', 'five'), never);
  exchange();
  assert.equal(shown(here), shown(there));
  assert.equal(shown(here), 'one 2 3\nnew\nfive');
});

test('combining words keeps both sides’ changes, and the applied text where they overlap', () => {
  const merged = (before: string, after: string, live: string) => mergeWords(before, after, live)
    .reduceRight((text, { start, end, text: added }) => text.slice(0, start) + added + text.slice(end), live);
  assert.equal(merged('a b c d', 'a X c d', 'a b c Y'), 'a X c Y');
  assert.equal(merged('a b c', 'a b c mine', 'theirs a b c'), 'theirs a b c mine');
  assert.equal(merged('a b c', 'a c', 'a b new c'), 'a new c');
  assert.equal(merged('a b c d e', 'a X e', 'a b Y d e'), 'a X e');
  assert.equal(merged('a b c d e', 'a B c D e', 'a Z e'), 'a B c D e');
  assert.equal(merged('a b', 'a b', 'a changed'), 'a changed');
  // Whatever each side does, the applied words are all there when nothing else changed.
  const pick = (seed: number) => Array.from({ length: 6 }, (_, index) => 'abc'[(seed * (index + 3) * 7 + index * index) % 3]).join(' ');
  for (let seed = 0; seed < 60; seed++) assert.equal(merged(pick(seed), pick(seed + 7), pick(seed)), pick(seed + 7));
});
