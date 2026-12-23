import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { insertBlocks, insertInline } from '../../src/shared/features/notes/editor/noteInsertion';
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

test('an image inserted in a table or code goes below it, leaving it whole', () => {
  assert.deepEqual(insertAt([{ type: 'table', content: [row('tableHeader', 'Term'), row('tableCell', 'Meaning')] }, paragraph('after')], 'Term', 2).blocks,
    ['TermMeaning', 'image', 'after']);
  assert.deepEqual(insertAt([{ type: 'codeBlock', content: [{ type: 'text', text: 'let a' }] }], 'let a', 2).blocks, ['let a', 'image', '']);
});
