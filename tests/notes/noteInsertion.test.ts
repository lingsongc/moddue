import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import * as Y from 'yjs';
import { EditorState } from '@tiptap/pm/state';
import { equationChange, holdElement, insertBlocks, insertInline } from '../../src/shared/features/notes/editor/noteInsertion';
import { element } from '../helpers/noteDocs';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';

const schema = getSchema(noteExtensions());
const paragraph = (text = ''): JSONContent => ({ type: 'paragraph', ...text && { content: [{ type: 'text', text }] } });
const image = schema.nodes.image.create({ src: 'attachment:a' });
const row = (type: string, text: string): JSONContent => ({ type: 'tableRow', content: [{ type, content: [paragraph(text)] }] });

function insertAt(content: JSONContent[], text: string, offset: number) {
  const doc = schema.nodeFromJSON({ type: 'doc', content });
  let position = 1;
  doc.descendants((node, at) => { if (text && node.text === text) position = at; });
  const { doc: after, selection } = insertBlocks(EditorState.create({ doc }), position + offset, [image]);
  after.check();
  return { blocks: after.children.map(node => node.type.name === 'image' ? 'image' : node.textContent), typing: selection.$from.parent.textContent };
}

test('an image goes between the text before and after the cursor', () => {
  assert.deepEqual(insertAt([paragraph('one two')], 'one two', 3).blocks, ['one', 'image', ' two']);
  assert.deepEqual(insertAt([paragraph('one'), paragraph('two')], 'one', 3).blocks, ['one', 'image', 'two']);
  assert.deepEqual(insertAt([paragraph('one')], 'one', 0).blocks, ['image', 'one']);
});

test('an image takes the place of an empty paragraph, and typing carries on below it', () => {
  assert.deepEqual(insertAt([paragraph()], '', 0), { blocks: ['image', ''], typing: '' });
  assert.deepEqual(insertAt([paragraph('one')], 'one', 3).blocks, ['one', 'image', '']);
});

test('an inline equation goes in the text nearest its place, so an empty note gains no extra line', () => {
  const equation = schema.nodes.inlineMath.create({ latex: 'x' });
  const insert = (content: JSONContent[], position: number) => {
    const { doc, selection } = insertInline(EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content }) }), position, equation);
    doc.check();
    return { blocks: doc.children.map(node => node.children.map(child => child.type.name)), before: selection.$from.nodeBefore?.type.name };
  };
  assert.deepEqual(insert([paragraph()], 0), { blocks: [['inlineMath']], before: 'inlineMath' });
  assert.deepEqual(insert([paragraph('ab')], 2), { blocks: [['text', 'inlineMath', 'text']], before: 'inlineMath' });
  assert.deepEqual(insert([{ type: 'image', attrs: { src: 'attachment:a' } }], 1).blocks, [[], ['inlineMath'], []]);
});

test('an equation after a word gets a space before it, and none after a space, a bracket or at the start', () => {
  const equation = schema.nodes.inlineMath.create({ latex: 'x' });
  const before = (text: string) => {
    const state = EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: [paragraph(text)] }) });
    return insertInline(state, text.length + 1, equation).doc.textContent;
  };
  assert.deepEqual(['so', 'so ', 'f(', ''].map(before), ['so ', 'so ', 'f(', '']);
});

test('an image inserted in a table or code goes below it, leaving it whole', () => {
  assert.deepEqual(insertAt([{ type: 'table', content: [row('tableHeader', 'Term'), row('tableCell', 'Meaning')] }, paragraph('after')], 'Term', 2).blocks,
    ['TermMeaning', 'image', 'after']);
  assert.deepEqual(insertAt([{ type: 'codeBlock', content: [{ type: 'text', text: 'let a' }] }], 'let a', 2).blocks, ['let a', 'image', '']);
});

test('an equation moves between the text and its own line, keeping its source', () => {
  const doc = schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ab' }, { type: 'inlineMath', attrs: { latex: 'x' } }] }] });
  const state = EditorState.create({ doc });
  const own = equationChange(state, 3, doc.nodeAt(3), 'x', true);
  own.tr.doc.check();
  assert.deepEqual(own.tr.doc.children.map(node => node.type.name), ['paragraph', 'blockMath', 'paragraph']);
  let position = 0;
  own.tr.doc.descendants((node, at) => { if (node === own.node) position = at; });
  const back = equationChange(EditorState.create({ doc: own.tr.doc }), position, own.node, 'x', false);
  back.tr.doc.check();
  assert.equal(back.node.type.name, 'inlineMath');
  assert.equal(back.node.attrs.latex, 'x');
});

test('a held equation is still found after text is typed right before it, and not once it is deleted', () => {
  const equation = element('inlineMath');
  const root = new Y.Doc().getXmlFragment('note');
  root.insert(0, [element('paragraph', ['ab', equation])]);
  const text = (value: string) => schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph',
    content: [{ type: 'text', text: value }, { type: 'inlineMath', attrs: { latex: 'x' } }] }] });
  const held = holdElement(root, text('ab'), 3);
  const paragraphElement = root.get(0) as Y.XmlElement;
  (paragraphElement.get(0) as Y.XmlText).insert(2, 'cd');
  assert.equal(held(root, text('abcd')), 5);
  paragraphElement.delete(1);
  assert.equal(held(root, schema.nodeFromJSON({ type: 'doc', content: [paragraph('abcd')] })), null);
});
