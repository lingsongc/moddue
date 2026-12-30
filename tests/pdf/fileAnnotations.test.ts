import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localEngine } from '@embedpdf/engine';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { strokeCount, strokeLook, withStroke } from '../../src/shared/features/pdf/domain/drawingStrokes';
import { decodeStrokes, distanceToLine, encodeStrokes, type Stroke } from '../../src/shared/features/pdf/domain/strokes';
import { makeAnnotatedCopy } from '../../src/shared/features/pdf/engine/annotatedCopy';
import { takeAnnotations } from '../../src/shared/features/pdf/engine/fileAnnotations';
import { pictureImage } from '../../src/shared/features/pdf/pdfPictures';
import { samples, samplesWithoutImages } from '../helpers/annotations';
import { pixelsOf, png, smallJpeg, testPixel } from '../helpers/images';
import { emptyPdf, pdfWith } from '../helpers/pdfs';

const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

async function copyOf(records: readonly AnnotationRecord[], { form = 'editable', bytes = emptyPdf(0, 90), image = png(1, 1, testPixel) }: { form?: 'drawn' | 'editable'; bytes?: Uint8Array; image?: Blob } = {}) {
  const made = await makeAnnotatedCopy(engine, { bytes, records, pictures: new Map([['image', await pictureImage(image)]]), form });
  if (made.outcome !== 'ok') throw new Error(made.outcome);
  return made.bytes;
}
async function takeBack(bytes: Uint8Array) {
  const taken = await takeAnnotations(engine, bytes.slice(), 'new-file');
  assert.ok(taken, 'its annotations are taken');
  return taken;
}
async function marksIn(bytes: Uint8Array) {
  const doc = await engine.open({ kind: 'bytes', bytes: bytes.slice() });
  try { return (await doc.annotations.list()).annotations; } finally { await doc.close(); }
}
/** Changes a copy the way another app could. */
async function changed(bytes: Uint8Array, name: string, patch: object) {
  const doc = await engine.open({ kind: 'bytes', bytes: bytes.slice() });
  try {
    const mark = (await doc.annotations.list()).annotations.find(({ nm }) => nm?.endsWith(name))!;
    await doc.page(mark.page).annotations.update(mark.ref, { subtype: mark.subtype, ...patch } as never);
    return new Uint8Array(await doc.download());
  } finally { await doc.close(); }
}

test('every kind comes back from an editable copy as it was, on upright and turned pages', async () => {
  const records = samplesWithoutImages.flatMap(record => [record, { ...record, id: `${record.id}-turned`, page: 1 }]);
  const { records: back, bytes } = await takeBack(await copyOf(records));
  const plain = ({ kind, page, geometry, color, opacity, width, text, fontSize, createdAt, strokes }: AnnotationRecord) =>
    JSON.stringify({ kind, page, geometry, color, opacity, width, text, fontSize, createdAt, strokes: strokes === null ? null : strokes.split(';').length });
  assert.deepEqual(back.map(plain).sort(), records.map(plain).sort());
  assert.ok(back.every(({ attachmentId }) => attachmentId === 'new-file'));
  assert.deepEqual(await marksIn(bytes), [], 'nothing shows twice');
  assert.ok(!new TextDecoder('latin1').decode(bytes).includes('Check this'), 'the removed text isn’t left in the file');
});

test('a picture comes back from an editable copy with its exact pixels, on upright and turned pages', async () => {
  const see = (x: number, y: number) => [...testPixel(x, y), (x * 9) % 256];
  for (const pixel of [testPixel, see]) {
    const geometry = { box: { x: 20.13, y: 30.7, width: 61.37, height: 61.37 * 17 / 31 } }, picture = { ...samples.picture, geometry, text: 'Look here' };
    const records = [0, 1, 2, 3].map(page => ({ ...picture, id: `p${page}`, page }));
    const { records: back, pictures, bytes } = await takeBack(await copyOf(records, { bytes: emptyPdf(0, 90, 180, 270), image: png(31, 17, pixel) }));
    assert.deepEqual(back.map(({ kind, page, text, createdAt }) => [kind, page, text, createdAt]), records.map(({ kind, page, text, createdAt }) => [kind, page, text, createdAt]));
    assert.deepEqual(back.map(({ imageId }) => imageId), pictures.map(({ id }) => id));
    for (const { geometry: found } of back) assert.ok(found && 'box' in found && Math.abs(found.box.width - geometry.box.width) < 0.01 && Math.abs(found.box.x - geometry.box.x) < 0.01);
    for (const { contents } of pictures) {
      assert.equal(contents.type, 'image/png');
      const { width, height, at } = await pixelsOf(contents);
      assert.deepEqual([width, height], [31, 17]);
      for (let y = 0; y < 17; y++) for (let x = 0; x < 31; x++) {
        const [r, g, b, a = 255] = pixel(x, y);
        assert.equal(at(x, y)[3], a);
        if (a > 0) assert.deepEqual(at(x, y).slice(0, 3), [r, g, b]);
      }
    }
    assert.deepEqual(await marksIn(bytes), []);
  }
});

test('a JPEG picture comes back as the same file', async () => {
  const { pictures } = await takeBack(await copyOf([{ ...samples.picture, page: 1, geometry: { box: { x: 20, y: 30, width: 32, height: 32 } } }], { image: smallJpeg }));
  assert.equal(pictures[0].contents.type, 'image/jpeg');
  assert.deepEqual(Buffer.from(await pictures[0].contents.arrayBuffer()), Buffer.from(await smallJpeg.arrayBuffer()));
});

test('a stamp from another app stays in the PDF', async () => {
  const pdf = await changed(await copyOf([samples.picture]), 'picture', { name: 'Approved' });
  assert.equal(await takeAnnotations(engine, pdf, 'new-file'), null);
  assert.deepEqual((await marksIn(pdf)).map(({ subtype }) => subtype), ['stamp']);
});

test('pen strokes keep their shape, colours and widths, without the erased ones', async () => {
  const loop: Stroke = Array.from({ length: 20 }, (_, i) => [50 + 3 * Math.cos(i / 3), 50 + 3 * Math.sin(i / 3)] as const);
  let pen: AnnotationRecord = { ...samples.pen, strokes: encodeStrokes([loop, [[1, 1], [9, 9]], [[40, 40]]]) };
  pen = withStroke(withStroke(pen, 1, null), 2, { dx: 5, dy: 0, color: '#112233', width: 4 });
  const { records: [back, ...others] } = await takeBack(await copyOf([pen]));
  assert.deepEqual([others.length, strokeCount(back)], [0, 2]);
  const [first, dot] = decodeStrokes(back.strokes!);
  assert.ok(loop.every(point => first.slice(1).some((to, i) => distanceToLine(point, first[i], to) < 0.1)));
  assert.deepEqual(dot, [[45, 40]]);
  assert.deepEqual([strokeLook(back, 0), strokeLook(back, 1)], [{ dx: 0, dy: 0, color: '#ffd54a', width: 2 }, { dx: 0, dy: 0, color: '#112233', width: 4 }]);
});

test('a page of dense handwriting comes back whole, in as many drawings as it needs', async () => {
  const strokes = Array.from({ length: 100 }, (_, n): Stroke => Array.from({ length: 50 }, (_, i) => [20 + n * 5 + i * 0.6 + 2 * Math.sin(i / 2), 50 + 4 * Math.cos(i / 2.2)] as const));
  const { records } = await takeBack(await copyOf([{ ...samples.pen, strokes: encodeStrokes(strokes) }]));
  assert.ok(records.length > 1);
  assert.equal(records.reduce((count, record) => count + strokeCount(record), 0), 100);
});

test('adding the same copy twice gives annotations of their own', async () => {
  const copy = await copyOf(samplesWithoutImages);
  const ids = [...(await takeBack(copy)).records, ...(await takeBack(copy)).records].map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => !(id in samples)));
});

test('what another app changed in the copy comes back changed', async () => {
  const { records } = await takeBack(await changed(await copyOf([samples.comment]), 'comment', { contents: 'Changed elsewhere' }));
  assert.deepEqual(records.map(({ text }) => text), ['Changed elsewhere']);
});

test('a note another app put on a mark comes back with it', async () => {
  const { records, bytes } = await takeBack(await changed(await copyOf([samples.highlight, samples.comment]), 'highlight', { contents: 'A note' }));
  assert.deepEqual(records.map(({ kind, text }) => [kind, text]), [['highlight', 'A note'], ['comment', 'Check this']]);
  assert.deepEqual(await marksIn(bytes), []);
});

test('a comment replied to in another app stays in the PDF with its reply', async () => {
  const doc = await engine.open({ kind: 'bytes', bytes: await copyOf([samples.comment, samples.underline]) });
  const comment = (await doc.annotations.list()).annotations.find(({ subtype }) => subtype === 'text')!;
  await doc.page(comment.page).annotations.create({ subtype: 'text', contents: 'A reply', rect: { x: 50, y: 60, width: 20, height: 20 }, reply: { to: comment.ref } } as never);
  const replied = new Uint8Array(await doc.download());
  await doc.close();
  const { records, bytes } = await takeBack(replied);
  assert.deepEqual(records.map(({ kind }) => kind), ['underline']);
  assert.deepEqual((await marksIn(bytes)).map(({ contents }) => contents).sort(), ['A reply', 'Check this']);
});

test('PDFs without annotations, and ones that can’t be read, are left alone', async () => {
  const drawn = await copyOf([samples.pen], { form: 'drawn' });
  for (const bytes of [emptyPdf(0), drawn, new TextEncoder().encode('not a PDF')]) assert.equal(await takeAnnotations(engine, bytes, 'new-file'), null);
});

// As other apps write them, with a popup and an author, and often without a name.
const theirs = [
  '<</Type/Annot/Subtype/Highlight/Rect[80 700 300 720]/QuadPoints[80 720 300 720 80 700 300 700]/C[1 .8 .2]/F 4/T(Tutor)/Popup 5 0 R>>',
  '<</Type/Annot/Subtype/Popup/Rect[400 700 500 800]/Parent 4 0 R>>',
  '<</Type/Annot/Subtype/Text/Rect[400 690 420 710]/F 28/T(Tutor)/Contents(See page 4)/Name/Note>>',
  '<</Type/Annot/Subtype/FreeText/Rect[80 500 300 540]/F 4/DA(1 0 0 rg /Helv 12 Tf)/Contents(Typed)/IT/FreeTextTypeWriter>>',
  '<</Type/Annot/Subtype/Ink/Rect[80 200 300 240]/F 4/C[0 0 1]/InkList[[80 200 100 210 120 205]]/BS<</W 3>>>>',
  '<</Type/Annot/Subtype/Ink/Rect[80 200 300 240]/F 4/C[1 0 0]/InkList[[80 230 100 240]]/BS<</W 1>>>>',
];
const kept = {
  dashed: '<</Type/Annot/Subtype/Square/Rect[80 100 300 140]/F 4/C[1 0 0]/BS<</W 2/S/D/D[3 3]>>>>',
  cloudy: '<</Type/Annot/Subtype/Square/Rect[80 150 300 190]/F 4/C[1 0 0]/BE<</S/C/I 1>>/BS<</W 2>>>>',
  measured: '<</Type/Annot/Subtype/Line/Rect[80 300 300 340]/L[82 302 290 330]/F 4/C[1 0 0]/Cap true/Contents(5 cm)/BS<</W 2>>>>',
  filledBox: '<</Type/Annot/Subtype/FreeText/Rect[80 400 300 440]/F 4/DA(0 g /Helv 12 Tf)/C[1 1 0]/Contents(Filled)/BS<</W 0>>>>',
  locked: '<</Type/Annot/Subtype/Text/Rect[400 590 420 610]/F 132/Contents(Locked)>>',
  hidden: '<</Type/Annot/Subtype/Text/Rect[400 490 420 510]/F 2/Contents(Hidden)>>',
};

test('annotations from another app become editable, the strokes of a page together with their own colours', async () => {
  for (const packed of [false, true]) {
    const { records, bytes } = await takeBack(pdfWith(theirs, { packed }));
    assert.deepEqual(records.map(({ kind, text }) => [kind, text]).sort(), [['comment', 'See page 4'], ['highlight', ''], ['pen', ''], ['textBox', 'Typed']]);
    const pen = records.find(({ kind }) => kind === 'pen')!;
    assert.deepEqual([0, 1].map(stroke => [strokeLook(pen, stroke)?.color, strokeLook(pen, stroke)?.width]), [['#0000ff', 3], ['#ff0000', 1]]);
    assert.deepEqual(await marksIn(bytes), [], 'nothing shows twice');
  }
});

test('annotations a record would lose something of stay in the PDF', async () => {
  const { records, bytes } = await takeBack(pdfWith([...theirs, ...Object.values(kept)]));
  assert.equal(records.length, 4);
  assert.equal((await marksIn(bytes)).length, Object.keys(kept).length);
  assert.equal(await takeAnnotations(engine, pdfWith(Object.values(kept)), 'new-file'), null);
});

test('they are taken even out of a PDF whose table of contents is damaged', async () => {
  const text = new TextDecoder('latin1').decode(pdfWith(theirs));
  const { records, bytes } = await takeBack(new TextEncoder().encode(text.replace(/startxref\n\d+/, 'startxref\n7')));
  assert.equal(records.length, 4);
  assert.deepEqual(await marksIn(bytes), []);
});

test('notes, who wrote them, and shapes from another app are kept', async () => {
  const start = '/Type/Annot/F 4/T(Tutor)/C[1 0 0]/BS<</W 2>>';
  const { records, bytes } = await takeBack(pdfWith([
    `<<${start}/Subtype/Highlight/Rect[80 600 300 620]/QuadPoints[80 620 300 620 80 600 300 600]/Contents(Why?)>>`,
    `<<${start}/Subtype/Ink/Rect[80 200 300 240]/InkList[[80 200 100 210]]/Contents(This stroke)>>`, `<<${start}/Subtype/Ink/Rect[80 200 300 240]/InkList[[180 200 200 210]]>>`,
    `<<${start}/Subtype/Square/Rect[80 100 300 140]/IC[1 1 0]>>`, `<<${start}/Subtype/Circle/Rect[80 100 300 140]>>`,
    `<<${start}/Subtype/Line/Rect[80 300 300 340]/L[82 302 290 330]/LE[/None/OpenArrow]>>`, `<<${start}/Subtype/Line/Rect[80 300 300 340]/L[82 302 290 330]>>`,
    `<<${start}/Subtype/Polygon/Rect[80 400 300 440]/Vertices[82 402 290 402 200 430]>>`, `<<${start}/Subtype/PolyLine/Rect[80 500 300 540]/Vertices[82 502 290 502 200 530]>>`]));
  assert.deepEqual(records.map(({ kind }) => kind).sort(), ['arrow', 'ellipse', 'highlight', 'line', 'pen', 'polygon', 'polyline', 'rectangle']);
  assert.ok(records.every(({ author }) => author === 'Tutor'));
  const of = (kind: string) => records.find(record => record.kind === kind)!;
  assert.deepEqual([of('highlight').text, of('pen').strokeNotes, of('rectangle').fill], ['Why?', [{ stroke: 0, text: 'This stroke' }], '#ffff00']);
  assert.deepEqual(await marksIn(bytes), []);
});
