import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { noteExtensions } from '../../src/shared/features/notes/editor/noteExtensions';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css') ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { selectsFirstRow } = await import('../../src/shared/features/notes/editor/TableControls');
hook.deregister();

test('cells dragged from the header into the rows below still count as including the header', () => {
  const row = (type: string) => ({ type: 'tableRow', content: [{ type, content: [{ type: 'paragraph' }] }] });
  const doc = getSchema(noteExtensions()).nodeFromJSON({ type: 'doc', content: [{ type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] }] });
  const cells: number[] = [];
  doc.descendants((node, position) => { if (/^table(Cell|Header)$/.test(node.type.name)) cells.push(position); });
  const select = (from: number, to: number) => EditorState.create({ doc, selection: CellSelection.create(doc, cells[from], cells[to]) });
  assert.equal(selectsFirstRow(select(0, 1)), true);
  assert.equal(selectsFirstRow(select(1, 0)), true);
  assert.equal(selectsFirstRow(select(1, 2)), false);
});
