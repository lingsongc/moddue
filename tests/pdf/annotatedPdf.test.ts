import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localEngine } from '@embedpdf/engine';
import { annotationsFingerprint } from '../../src/shared/features/pdf/annotationsFingerprint';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { makeAnnotatedCopy } from '../../src/shared/features/pdf/engine/annotatedCopy';
import { samples } from '../helpers/annotations';
import { emptyPdf } from '../helpers/pdfs';

const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

const all = Object.values(samples);
const make = (bytes: Uint8Array, records: readonly AnnotationRecord[], form: 'drawn' | 'editable') => makeAnnotatedCopy(engine, { bytes, records, form });
async function read(pdf: Uint8Array) {
  const doc = await engine.open({ kind: 'bytes', bytes: pdf.slice() });
  try {
    const { pages } = await doc.pages.list();
    const { annotations } = await doc.annotations.list();
    return annotations.map(({ nm, subtype, page, contents }) => ({ name: nm, subtype, contents, page: pages.findIndex(({ ref }) => ref.objectNumber === page.objectNumber) }));
  } finally { await doc.close(); }
}
async function copied(result: Awaited<ReturnType<typeof make>>): Promise<Uint8Array> {
  assert.equal(result.outcome, 'ok');
  return result.outcome === 'ok' ? result.bytes : new Uint8Array();
}

test('an editable copy holds every annotation, on its own page', async () => {
  const records = all.map((record, index) => ({ ...record, page: index % 2 }));
  const found = await read(await copied(await make(emptyPdf(0, 90), records, 'editable')));
  assert.deepEqual(found.map(({ name, page }) => [name, page]).sort(), records.map(({ id, page }) => [id, page]).sort());
});

test('a copy with the marks drawn in keeps only comments as annotations, with their text', async () => {
  const original = emptyPdf(0, 90), plain = original.length;
  const pdf = await copied(await make(original, all.map((record, index) => ({ ...record, page: index % 2 })), 'drawn'));
  assert.deepEqual((await read(pdf)).map(({ name, contents }) => [name, contents]), [['comment', 'Check this']]);
  assert.ok(pdf.length > plain, 'the marks are in the page');
});

test('annotations already in the PDF stay annotations', async () => {
  const theirs = { ...samples.highlight, id: 'theirs' };
  const file = await copied(await make(emptyPdf(0), [theirs], 'editable'));
  for (const form of ['drawn', 'editable'] as const) {
    const names = (await read(await copied(await make(file.slice(), [samples.pen], form)))).map(({ name }) => name).sort();
    assert.deepEqual(names, form === 'drawn' ? ['theirs'] : ['pen', 'theirs']);
  }
});

test('a copy that would miss an annotation isn’t made', async () => {
  for (const form of ['drawn', 'editable'] as const) {
    assert.deepEqual(await make(emptyPdf(0), [samples.pen, { ...samples.comment, page: 7 }], form), { outcome: 'failed' });
  }
  assert.deepEqual(await make(new TextEncoder().encode('not a PDF'), all, 'drawn'), { outcome: 'failed' });
});

test('the fingerprint is the same for the same annotations on every device', async () => {
  const elsewhere = [...all].reverse().map(record => ({ ...record, appDataId: 'another-dataset' }));
  assert.equal(await annotationsFingerprint(all), await annotationsFingerprint(elsewhere));
  assert.match((await annotationsFingerprint(all))!, /^[0-9a-f]{64}$/);
  assert.equal(await annotationsFingerprint([]), null);
});

test('any edit that shows changes the fingerprint', async () => {
  const { comment, pen } = samples;
  const edits: AnnotationRecord[][] = [[pen], [pen, { ...comment, text: 'Other' }], [pen, { ...comment, color: '#000000' }], [pen, { ...comment, geometry: { point: [1, 2] } }],
    [{ ...pen, geometry: { dx: 0, dy: 0, erased: [1] } }, comment], [{ ...pen, width: 4 }, comment], [pen, { ...comment, page: 1 }]];
  const prints = await Promise.all([[pen, comment], ...edits].map(annotationsFingerprint));
  assert.equal(new Set(prints).size, prints.length);
});
