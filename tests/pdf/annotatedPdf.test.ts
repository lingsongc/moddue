import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localEngine } from '@embedpdf/engine';
import { annotationsFingerprint } from '../../src/shared/features/pdf/annotationsFingerprint';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { strokeLook, withStroke } from '../../src/shared/features/pdf/domain/drawingStrokes';
import { encodeStrokes, type Stroke } from '../../src/shared/features/pdf/domain/strokes';
import { makeAnnotatedCopy } from '../../src/shared/features/pdf/engine/annotatedCopy';
import { pictureImage, type PictureImage } from '../../src/shared/features/pdf/pdfPictures';
import { samples, samplesWithoutImages } from '../helpers/annotations';
import { png, testPixel } from '../helpers/images';
import { emptyPdf } from '../helpers/pdfs';

const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

const all = samplesWithoutImages;
const make = (bytes: Uint8Array, records: readonly AnnotationRecord[], form: 'drawn' | 'editable', pictures: ReadonlyMap<string, PictureImage> = new Map()) => makeAnnotatedCopy(engine, { bytes, records, pictures, form });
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

test('an editable copy holds every annotation, on its own page, and each stroke by itself', async () => {
  const records = all.map((record, index) => ({ ...record, page: index % 2 })).map(record => record.kind === 'pen' ? withStroke(record, 1, null) : record);
  const found = await read(await copied(await make(emptyPdf(0, 90), records, 'editable')));
  assert.deepEqual(found.map(({ name, page }) => [name, page]).sort(), records.flatMap(({ id, page, kind }) => (kind === 'pen' ? ['/0', '/2'] : kind === 'highlighter' ? ['/0', '/1', '/2'] : ['']).map(stroke => [id + stroke, page])).sort());
});

test('a copy that would miss a picture isn’t made', async () => {
  for (const form of ['drawn', 'editable'] as const) {
    assert.deepEqual(await make(emptyPdf(0), [samples.pen, samples.picture], form), { outcome: 'failed' });
  }
});

test('a copy with the marks drawn in has the picture’s exact pixels, under the marks made after it', async () => {
  const picture = { ...samples.picture, geometry: { box: { x: 100, y: 100, width: 60, height: 40 } } };
  const over = { ...samples.rectangle, color: '#ff0000', fill: '#ff0000', geometry: { box: { x: 110, y: 110, width: 10, height: 10 } } };
  const images = new Map([['image', await pictureImage(png(60, 40, testPixel))]]);
  const doc = await engine.open({ kind: 'bytes', bytes: (await copied(await make(emptyPdf(0), [picture, over], 'drawn', images))).slice() });
  try {
    assert.deepEqual((await doc.annotations.list()).annotations, []);
    const [{ ref }] = (await doc.pages.list()).pages;
    const { data, stride } = await doc.page(ref).render.raw({ viewport: { kind: 'scale', scale: 1 } });
    const at = (x: number, y: number) => [...new Uint8Array(data, y * stride + x * 4, 3)];
    for (const [x, y] of [[0, 0], [59, 39], [30, 5], [40, 30]]) assert.deepEqual(at(100 + x, 100 + y), testPixel(x, y));
    assert.deepEqual(at(115, 115), [255, 0, 0]);
  } finally { await doc.close(); }
});

test('a copy with the marks drawn in keeps only comments as annotations, with their text', async () => {
  const original = emptyPdf(0, 90), plain = original.length;
  const pdf = await copied(await make(original, all.map((record, index) => ({ ...record, page: index % 2 })), 'drawn'));
  assert.deepEqual((await read(pdf)).map(({ name, contents }) => [name, contents]), [['comment', 'Check this']]);
  assert.ok(pdf.length > plain, 'the marks are in the page');
});

test('the note on a mark drawn into the page is kept as a comment beside it, within the page', async () => {
  const noted = { ...samples.highlight, geometry: { quads: [[500, 10, 594, 10, 594, 22, 500, 22]] } as AnnotationRecord['geometry'], text: 'Why?', author: 'Tutor' };
  const stroke = withStroke(samples.pen, 0, { ...strokeLook(samples.pen, 0)!, note: 'This one' });
  const doc = await engine.open({ kind: 'bytes', bytes: (await copied(await make(emptyPdf(0), [noted, stroke], 'drawn'))).slice() });
  try {
    const { annotations } = await doc.annotations.list(), [{ size }] = (await doc.pages.list()).pages;
    assert.deepEqual(annotations.map(({ subtype, contents, author }) => [subtype, contents, author ?? null]), [['text', 'Why?', 'Tutor'], ['text', 'This one', null]]);
    assert.ok(annotations.every(mark => 'rect' in mark && mark.rect.x + mark.rect.width <= size.width));
  } finally { await doc.close(); }
  const editable = await read(await copied(await make(emptyPdf(0), [noted], 'editable')));
  assert.deepEqual(editable.map(({ subtype, contents }) => [subtype, contents]), [['highlight', 'Why?']]);
});

test('small handwriting keeps its shape in a copy, and a highlighter stroke stays whole', async () => {
  // A loop six points across; the library redraws any stroke of more than two points up to 1.4 points away.
  const loop: Stroke = Array.from({ length: 20 }, (_, i) => [50 + 3 * Math.cos(i / 3), 50 + 3 * Math.sin(i / 3)] as const);
  const records = [samples.pen, samples.highlighter].map(record => ({ ...record, strokes: encodeStrokes([loop]) }));
  const doc = await engine.open({ kind: 'bytes', bytes: (await copied(await make(emptyPdf(0), records, 'editable'))).slice() });
  try {
    const { annotations } = await doc.annotations.list();
    const strokesOf = (name: string) => annotations.flatMap(mark => mark.nm === `${name}/0` && mark.subtype === 'ink' ? mark.inkList : []);
    const pieces = strokesOf('pen');
    assert.ok(pieces.every(piece => piece.length === 2));
    pieces.flat().forEach(({ x, y }) => assert.ok(Math.abs(Math.hypot(x - 50, y - 50) - 3) < 0.1));
    pieces.slice(1).forEach(([from], i) => assert.ok(Math.hypot(from.x - pieces[i][1].x, from.y - pieces[i][1].y) < 0.01, 'no gap'));
    assert.equal(strokesOf('highlighter').length, 1);
  } finally { await doc.close(); }
});

test('annotations already in the PDF stay annotations', async () => {
  const theirs = { ...samples.highlight, id: 'theirs' };
  const file = await copied(await make(emptyPdf(0), [theirs], 'editable'));
  for (const form of ['drawn', 'editable'] as const) {
    const names = (await read(await copied(await make(file.slice(), [samples.pen], form)))).map(({ name }) => name).sort();
    assert.deepEqual(names, form === 'drawn' ? ['theirs'] : ['pen/0', 'pen/1', 'pen/2', 'theirs']);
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
    [withStroke(pen, 1, null), comment], [withStroke(pen, 1, { dx: 0, dy: 0, color: '#112233', width: 2 }), comment], [{ ...pen, width: 4 }, comment], [pen, { ...comment, page: 1 }]];
  const prints = await Promise.all([[pen, comment], ...edits].map(annotationsFingerprint));
  assert.equal(new Set(prints).size, prints.length);
});
