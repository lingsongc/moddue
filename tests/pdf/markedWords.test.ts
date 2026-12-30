import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { charRangeForTextOffsets, localEngine } from '@embedpdf/engine';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { readMarkedWords } from '../../src/shared/features/pdf/engine/markedWords';
import { samples } from '../helpers/annotations';
import { textPdf } from '../helpers/pdfs';

const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

const lines = ['Sorting puts items in order', 'Graphs have nodes and edges', 'Trees are graphs too'];
type Quad = [number, number, number, number, number, number, number, number];
/** Marks the given words the way the viewer does, from where the library says they are. */
async function markAndRead(...marks: [from: string, to: string][]) {
  const doc = await engine.open({ kind: 'bytes', bytes: textPdf(...lines) });
  try {
    const page = doc.page((await doc.pages.list()).pages[0].ref);
    const [layout, snapshot] = await Promise.all([page.text.layout(), page.text.get()]);
    const quads = marks.flatMap(([from, to]) => {
      const start = snapshot.text.indexOf(from), end = snapshot.text.indexOf(to, start) + to.length;
      return layout.segments(charRangeForTextOffsets(snapshot, { start, count: end - start })).map(({ rect: { x, y, width, height } }): Quad => [x, y, x + width, y, x + width, y + height, x, y + height]);
    });
    const record: AnnotationRecord = { ...samples.highlight, geometry: { quads } };
    return (await readMarkedWords(page.text, [record, samples.comment])).get(record.id);
  } finally { await doc.close(); }
}

test('marked words are read without the rest of their line or the lines around it', async () => {
  assert.equal(await markAndRead(['nodes', 'nodes']), 'nodes');
  assert.equal(await markAndRead(['Graphs have', 'edges']), lines[1]);
});

test('marked words over several lines are read as one phrase', async () => {
  assert.equal(await markAndRead(['in order', 'nodes']), 'in order Graphs have nodes');
});

test('words marked apart are kept apart', async () => {
  assert.equal(await markAndRead(['Sorting', 'Sorting'], ['order', 'order']), 'Sorting order');
});

test('marks over no text, and annotations that mark none, have no words', async () => {
  const doc = await engine.open({ kind: 'bytes', bytes: textPdf(...lines) });
  try {
    const page = doc.page((await doc.pages.list()).pages[0].ref);
    assert.equal((await readMarkedWords(page.text, [samples.highlight, samples.pen, samples.comment])).size, 0);
  } finally { await doc.close(); }
});
