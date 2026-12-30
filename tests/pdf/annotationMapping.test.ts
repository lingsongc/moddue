import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localEngine, type AnnotationPatch } from '@embedpdf/engine';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { annotationScope, growBox, inkFields } from '../../src/shared/features/pdf/engine/annotationMapping';
import { createAnnotationView, type AnnotationActivity } from '../../src/shared/features/pdf/engine/annotationView';
import { decodeStrokes } from '../../src/shared/features/pdf/domain/strokes';
import { sampleStrokes, samples } from '../helpers/annotations';

// The real library: its format is what these tests are about. The WebAssembly build is the one browsers use.
const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

/** A PDF with one empty page. */
function emptyPdf(rotation: number): Uint8Array {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Rotate ${rotation}>>`];
  let text = '%PDF-1.7\n';
  const offsets = objects.map((object, index) => {
    const offset = text.length;
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = text.length;
  text += `xref\n0 4\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 4/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
  return new TextEncoder().encode(text);
}

async function open(t: { after(run: () => unknown): void }, rotation = 0) {
  const doc = await engine.open({ kind: 'bytes', bytes: emptyPdf(rotation) }, { sync: 'client', scope: annotationScope, identity: { userId: 'me' } });
  t.after(() => doc.close());
  const page = (await doc.pages.list()).pages[0].ref;
  const activity: AnnotationActivity = { busy: () => new Set(), onIdle: () => () => {}, allowEditing: () => {} };
  let leftOut = 0;
  const view = createAnnotationView({ sync: doc.sync, pages: [{ ref: page, rotation }], attachmentId: 'f', userId: 'me', activity, onLeftOut: () => { leftOut += 1; } });
  const changes: { id: string; annotation: AnnotationRecord | null }[] = [];
  view.onChange(changed => changes.push(...changed));
  const ref = async (name: string) => (await doc.sync.refOf({ kind: 'named', page, name }))!;
  const read = async (name: string) => (await doc.sync.snapshot()).records.find(record => record.key.kind === 'named' && record.key.name === name)?.data;
  const update = async (name: string, patch: AnnotationPatch) => { await doc.page(page).annotations.update(await ref(name), patch); };
  return { doc, page, view, changes, ref, read, update, leftOut: () => leftOut };
}

const show = (...put: AnnotationRecord[]) => ({ put, remove: [] });

test('every kind shows without being reported as a change, and comes back with only the edited field changed', async t => {
  const { view, changes, update } = await open(t);
  await view.show(show(...Object.values(samples)));
  assert.deepEqual(changes, []);
  for (const record of Object.values(samples)) {
    const patch = record.kind === 'textBox' ? { fontColor: '#112233' } : { color: '#112233' };
    await update(record.id, patch as AnnotationPatch);
    assert.deepEqual(changes.splice(0), [{ id: record.id, annotation: { ...record, color: '#112233' } }], record.kind);
  }
});

test('moving a drawing keeps its strokes and changes only where it is', async t => {
  const { view, changes, update, read } = await open(t);
  await view.show(show({ ...samples.pen, geometry: { dx: 5, dy: 0, erased: [1] } }));
  const data = await read('pen');
  assert.equal(data?.subtype === 'ink' && data.inkList.length, 2);
  const moved = [sampleStrokes[0], sampleStrokes[2]].map(stroke => stroke.map(([x, y]) => ({ x: x + 45.123, y: y + 7 })));
  await update('pen', { inkList: moved } as AnnotationPatch);
  assert.deepEqual(changes.splice(0), [{ id: 'pen', annotation: { ...samples.pen, geometry: { dx: 45.12, dy: 7, erased: [1] } } }]);
  await update('pen', { inkList: moved.slice(1) } as AnnotationPatch);
  assert.deepEqual(changes.splice(0).map(change => change.annotation?.geometry), [{ dx: 45.12, dy: 7, erased: [0, 1] }]);
});

test('a drawing the record can’t hold, such as a stretched one, goes back to how it was', async t => {
  const { view, changes, update, read } = await open(t);
  await view.show(show(samples.pen));
  const before = await read('pen');
  await update('pen', { inkList: sampleStrokes.map(stroke => stroke.map(([x, y]) => ({ x: x * 2, y: y * 2 }))) } as AnnotationPatch);
  await view.show(show());
  const after = await read('pen');
  assert.deepEqual([changes, after?.subtype === 'ink' && after.inkList], [[], before?.subtype === 'ink' && before.inkList]);
});

test('a change from another device shows after the person edited the same annotation', async t => {
  const { view, update, read } = await open(t);
  await view.show(show(samples.comment));
  await update('comment', { contents: 'Mine' } as AnnotationPatch);
  await update('comment', { contents: 'Mine again' } as AnnotationPatch);
  await view.show(show({ ...samples.comment, text: 'Theirs' }));
  assert.equal((await read('comment'))?.contents, 'Theirs');
  await view.show({ put: [], remove: ['comment'] });
  assert.equal(await read('comment'), null);
  await view.show(show(samples.comment));
  assert.equal((await read('comment'))?.contents, samples.comment.text);
});

test('a new annotation, its deletion and undoing that keep one ID', async t => {
  const { doc, page, changes } = await open(t);
  const { annotation } = await doc.page(page).annotations.create({ subtype: 'ink', inkList: [[{ x: 1.234, y: 2 }, { x: 5, y: 6 }]], color: '#112233', strokeWidth: 2 } as never);
  const { meta } = await doc.page(page).annotations.delete(annotation.ref);
  await doc.apply({ undoOf: meta.opId! });
  const [created, deleted, restored] = changes;
  assert.equal(created.annotation?.kind, 'pen');
  assert.deepEqual([created.annotation?.strokes, created.annotation?.attachmentId, created.annotation?.page], ['123,200,377,400', 'f', 0]);
  assert.deepEqual([deleted, restored], [{ id: created.id, annotation: null }, created]);
});

test('an annotation that can’t be shown doesn’t keep the others off the page', async t => {
  const { view, read } = await open(t);
  await view.show(show({ ...samples.comment, id: 'far', page: 7 }, { ...samples.highlight, color: 'wrong' }, samples.comment));
  assert.deepEqual([await read('highlight'), (await read('comment'))?.contents], [undefined, samples.comment.text]);
});

test('a text box made on a turned page reads upright there, and is stored without its turn', async t => {
  const { doc, page, view, changes, read, update } = await open(t, 90);
  await doc.page(page).annotations.create({ subtype: 'free-text', nm: 'box', box: { x: 10, y: 20, width: 200, height: 40 }, rotation: 270, contents: 'Hi',
    fontSize: 14, strokeWidth: 0, color: '#112233', fontColor: '#112233' } as never);
  const [{ annotation }] = changes.splice(0);
  assert.deepEqual([annotation?.text, annotation?.geometry], ['Hi', samples.textBox.geometry]);
  await view.show(show(samples.textBox));
  const shown = await read('textBox');
  assert.equal(shown?.subtype === 'free-text' && shown.rotation, 270);
  await update('textBox', { contents: 'Changed' } as AnnotationPatch);
  assert.deepEqual(changes.map(change => change.annotation), [{ ...samples.textBox, text: 'Changed' }]);
});

test('a new annotation a record can’t hold leaves the page again and is said to be left out', async t => {
  const { doc, page, changes, read, leftOut } = await open(t);
  await doc.page(page).annotations.create({ subtype: 'free-text', nm: 'long', box: { x: 10, y: 20, width: 200, height: 40 }, contents: 'x'.repeat(10_001) } as never);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual([changes, leftOut(), await read('long') ?? null], [[], 1, null]);
});

test('a text box grows away from the corner its text starts at, on turned pages too', () => {
  const box = { x: 100, y: 100, width: 80, height: 20 };
  // Where the text's top left corner is drawn, once the box is turned around its middle.
  const start = ({ x, y, width, height }: typeof box, turn: number) => {
    const angle = turn * Math.PI / 180, across = -width / 2, down = -height / 2;
    return [x + width / 2 + across * Math.cos(angle) - down * Math.sin(angle), y + height / 2 + across * Math.sin(angle) + down * Math.cos(angle)].map(value => Math.round(value * 100) / 100);
  };
  for (const turn of [0, 90, 180, 270]) {
    const grown = growBox(box, 60, turn);
    assert.deepEqual([grown.width, grown.height, start(grown, turn)], [80, 60, start(box, turn)], String(turn));
  }
});

test('a new drawing is stored with exactly the strokes it was made of, a dot included', async t => {
  const { doc, page, changes, leftOut } = await open(t);
  const strokes = [[[10.12, 20.99], [33.33, 44.44], [90, 12.5]], [[200, 300], [200.01, 300]]] as const;
  for (const kind of ['pen', 'highlighter'] as const) {
    await doc.page(page).annotations.create(inkFields({ kind, colour: '#c62828', width: 4 }, strokes));
    const annotation = changes.splice(0).at(-1)?.annotation;
    assert.equal(annotation?.kind, kind);
    assert.deepEqual([annotation?.color, annotation?.width, annotation?.geometry], ['#c62828', 4, { dx: 0, dy: 0, erased: [] }]);
    assert.deepEqual(decodeStrokes(annotation?.strokes ?? ''), strokes);
  }
  assert.equal(leftOut(), 0);
});

test('one drag of the eraser over a moved drawing and another one is stored, and undone in one step', async t => {
  const { doc, view, changes, ref } = await open(t);
  const moved: AnnotationRecord = { ...samples.pen, geometry: { dx: 5, dy: 9, erased: [] } };
  await view.show(show(moved, samples.highlighter));
  const left = [sampleStrokes[0], sampleStrokes[2]].map(stroke => stroke.map(([x, y]) => ({ x: x + 5, y: y + 9 })));
  const { opId } = await doc.apply({ ops: [{ type: 'annotations.update', ref: await ref('pen'), patch: { subtype: 'ink', inkList: left } },
    { type: 'annotations.delete', ref: await ref('highlighter') }] }).then(({ meta }) => meta);
  const byId = () => Object.fromEntries(changes.splice(0).map(({ id, annotation }) => [id, annotation]));
  assert.deepEqual(byId(), { pen: { ...moved, geometry: { dx: 5, dy: 9, erased: [1] } }, highlighter: null });
  await doc.apply({ undoOf: opId });
  assert.deepEqual(byId(), { pen: moved, highlighter: samples.highlighter });
});
