import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { localEngine, type AnnotationPatch } from '@embedpdf/engine';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { annotationScope, growBox, inkFields, noteIn, shapeFields } from '../../src/shared/features/pdf/engine/annotationMapping';
import { createAnnotationView, type AnnotationActivity } from '../../src/shared/features/pdf/engine/annotationView';
import { strokeLook, strokeName, withStroke } from '../../src/shared/features/pdf/domain/drawingStrokes';
import { createPdfPictures } from '../../src/shared/features/pdf/pdfPictures';
import type { StrokeGroup } from '../../src/shared/features/pdf/strokeGroups';
import { decodeStrokes, type Stroke } from '../../src/shared/features/pdf/domain/strokes';
import { sampleStrokes, samples, samplesWithoutImages } from '../helpers/annotations';
import { emptyPdf } from '../helpers/pdfs';

// The real library: its format is what these tests are about. The WebAssembly build is the one browsers use.
const engine = localEngine({ runtime: { prefer: 'wasm' } });
after(() => engine.destroy());

async function open(t: { after(run: () => unknown): void }, rotation = 0) {
  const doc = await engine.open({ kind: 'bytes', bytes: emptyPdf(rotation) }, { sync: 'client', scope: annotationScope, identity: { userId: 'me' } });
  t.after(() => doc.close());
  const page = (await doc.pages.list()).pages[0].ref;
  const activity: AnnotationActivity = { busy: () => new Set(), onIdle: () => () => {}, allowEditing: () => {} };
  let leftOut = 0;
  const made = new Map<string, Pick<StrokeGroup<unknown>, 'style' | 'strokes'>>();
  const stored = new Map<string, Blob>(), arrivals = new Set<() => void>();
  const pictures = createPdfPictures({ open: async id => stored.get(id) ?? null, subscribe: listener => { arrivals.add(listener); return () => { arrivals.delete(listener); }; } });
  pictures.follow();
  /** Brings an image onto the device, as a finished download does. */
  const bring = async (id: string, image: Blob) => { stored.set(id, image); arrivals.forEach(listener => listener()); await new Promise(resolve => setTimeout(resolve, 200)); };
  const view = createAnnotationView({ sync: doc.sync, pages: [{ ref: page, rotation }], attachmentId: 'f', userId: 'me', activity, drawingOf: id => made.get(id), pictures, onLeftOut: () => { leftOut += 1; } });
  const changes: { id: string; annotation: AnnotationRecord | null }[] = [];
  view.onChange(changed => changes.push(...changed));
  const ref = async (name: string) => (await doc.sync.refOf({ kind: 'named', page, name }))!;
  const read = async (name: string) => (await doc.sync.snapshot()).records.find(record => record.key.kind === 'named' && record.key.name === name)?.data;
  const update = async (name: string, patch: AnnotationPatch) => { await doc.page(page).annotations.update(await ref(name), patch); };
  /** Draws like the pen does: the drawing is known first, and its strokes reach the page one after another. */
  const draw = async (id: string, strokes: readonly Stroke[], style: StrokeGroup<unknown>['style'] = { kind: 'pen', colour: '#c62828', width: 2 }) => {
    made.set(id, { style, strokes });
    const steps: string[] = [];
    for (const [number, stroke] of strokes.entries()) steps.push((await doc.page(page).annotations.create({ nm: strokeName(id, number), ...inkFields(style, stroke) })).meta.opId!);
    return steps;
  };
  return { pictures, bring, draw, doc, page, view, changes, ref, read, update, leftOut: () => leftOut };
}

const show = (...put: AnnotationRecord[]) => ({ put, remove: [] });

const strokesOnPage = async (read: Awaited<ReturnType<typeof open>>['read'], id: string) =>
  (await Promise.all(sampleStrokes.map((_, stroke) => read(strokeName(id, stroke))))).map(data => data?.subtype === 'ink' ? data.inkList[0].map(({ x, y }) => [x, y]) : null);

test('every kind shows without being reported as a change, and comes back with only the edited field changed', async t => {
  const { view, changes, update } = await open(t);
  await view.show(show(...samplesWithoutImages));
  assert.deepEqual(changes, []);
  for (const record of samplesWithoutImages.filter(({ strokes }) => strokes === null)) {
    const patch = record.kind === 'textBox' ? { fontColor: '#112233' } : { color: '#112233' };
    await update(record.id, patch as AnnotationPatch);
    assert.deepEqual(changes.splice(0), [{ id: record.id, annotation: { ...record, color: '#112233' } }], record.kind);
  }
});

test('a note on a mark, and on one stroke of a drawing, is shown, changed and taken away', async t => {
  const { view, changes, update, read } = await open(t);
  const noted = { ...samples.highlight, text: 'Why?', author: 'Tutor' };
  await view.show(show(noted, withStroke(samples.pen, 1, { ...strokeLook(samples.pen, 1)!, note: 'This dot' })));
  assert.deepEqual([(await read('highlight'))?.contents, (await read('highlight'))?.author, (await read('pen/1'))?.contents, (await read('pen/0'))?.contents ?? null], ['Why?', 'Tutor', 'This dot', null]);
  await update('highlight', { contents: '' } as AnnotationPatch);
  await update('pen/0', { contents: 'First' } as AnnotationPatch);
  await update('pen/1', { contents: '' } as AnnotationPatch);
  assert.deepEqual(changes.map(({ annotation }) => annotation?.strokeNotes ?? annotation?.text), ['', [{ stroke: 0, text: 'First' }, { stroke: 1, text: 'This dot' }], [{ stroke: 0, text: 'First' }]]);
  assert.equal(changes[0].annotation?.author, 'Tutor');
  await view.show(show(samples.pen));
  assert.equal((await read('pen/0'))?.contents ?? null, null, 'a note deleted on another device goes');
});

test('a shape drawn or reshaped here is stored as it looks', async t => {
  const { doc, page, view, changes, update } = await open(t);
  await doc.page(page).annotations.create({ subtype: 'line', nm: 'new', color: '#c62828', strokeWidth: 2, linePoints: { start: { x: 10, y: 20 }, end: { x: 110.126, y: 60 } }, lineEndings: { start: 'none', end: 'open-arrow' } } as never);
  const [{ annotation }] = changes.splice(0);
  assert.deepEqual([annotation?.kind, annotation?.geometry, annotation?.width, annotation?.author], ['arrow', { points: [[10, 20], [110.13, 60]], ends: ['none', 'open-arrow'] }, 2, null]);
  await view.show(show(samples.rectangle));
  await update('rectangle', { box: { x: 5, y: 6, width: 70, height: 80 } } as AnnotationPatch);
  await update('rectangle', { strokeWidth: 4 } as AnnotationPatch);
  assert.deepEqual(changes.at(-1)?.annotation, { ...samples.rectangle, width: 4, geometry: { box: { x: 5, y: 6, width: 70, height: 80 } } });
});

test('moving, recolouring and erasing one stroke leaves the others of its drawing alone', async t => {
  const { doc, view, changes, update, ref, read } = await open(t);
  await view.show(show(samples.pen));
  assert.deepEqual([changes, await strokesOnPage(read, 'pen')], [[], sampleStrokes]);
  const inkList = [sampleStrokes[2].map(([x, y]) => ({ x: x + 45.123, y: y + 7 }))];
  await update('pen/2', { inkList } as AnnotationPatch);
  await update('pen/2', { color: '#1D4ED8' } as AnnotationPatch);
  await update('pen/0', { strokeWidth: 4 } as AnnotationPatch);
  await doc.page((await doc.pages.list()).pages[0].ref).annotations.delete(await ref('pen/1'));
  assert.deepEqual(changes.map(change => [change.id, change.annotation?.strokeEdits]), [
    ['pen', '2,4512,700,#ffd54a,200'], ['pen', '2,4512,700,#1d4ed8,200'], ['pen', '0,0,0,#ffd54a,400;2,4512,700,#1d4ed8,200'], ['pen', '0,0,0,#ffd54a,400;1;2,4512,700,#1d4ed8,200']]);
  assert.deepEqual((await strokesOnPage(read, 'pen')).slice(0, 2), [sampleStrokes[0], null]);
});

test('a stroke changed or erased on another device changes here, and so does one that comes back', async t => {
  const { view, changes, read } = await open(t);
  await view.show(show(samples.pen));
  const moved = withStroke(samples.pen, 0, { dx: 5, dy: 9, color: '#1d4ed8', width: 2 });
  await view.show(show(withStroke(moved, 1, null)));
  assert.deepEqual(await strokesOnPage(read, 'pen'), [sampleStrokes[0].map(([x, y]) => [x + 5, y + 9]), null, sampleStrokes[2]]);
  await view.show(show(samples.pen));
  assert.deepEqual(await strokesOnPage(read, 'pen'), sampleStrokes);
  await view.show({ put: [], remove: ['pen'] });
  assert.deepEqual(await strokesOnPage(read, 'pen'), [null, null, null]);
  await view.show(show(samples.pen));
  assert.deepEqual([await strokesOnPage(read, 'pen'), changes], [sampleStrokes, []]);
});

test('a stroke the record can’t hold, such as a stretched one, goes back to how it was', async t => {
  const { view, changes, update, read } = await open(t);
  await view.show(show(samples.pen));
  await update('pen/0', { inkList: [sampleStrokes[0].map(([x, y]) => ({ x: x * 2, y: y * 2 }))] } as AnnotationPatch);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual([changes, await strokesOnPage(read, 'pen')], [[], sampleStrokes]);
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
  const { annotation } = await doc.page(page).annotations.create({ subtype: 'text', rect: { x: 50, y: 60, width: 20, height: 20 }, contents: 'Hi', color: '#ffd54a' } as never);
  const { meta } = await doc.page(page).annotations.delete(annotation.ref);
  await doc.apply({ undoOf: meta.opId! });
  const [created, deleted, restored] = changes;
  assert.equal(created.annotation?.kind, 'comment');
  assert.deepEqual([created.annotation?.text, created.annotation?.attachmentId, created.annotation?.page], ['Hi', 'f', 0]);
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

test('a note is read from comments and marks, not from text already on the page or an empty comment', () => {
  assert.equal(noteIn({ subtype: 'text', contents: 'Why?\rSee page 4' }), 'Why?\nSee page 4');
  assert.equal(noteIn({ subtype: 'highlight', contents: 'Good point' }), 'Good point');
  assert.equal(noteIn({ subtype: 'free-text', contents: 'Shown in its box' }), null);
  assert.equal(noteIn({ subtype: 'link', contents: 'Open the site' }), null);
  assert.equal(noteIn({ subtype: 'text', contents: ' ' }), null);
  assert.equal(noteIn({ subtype: 'highlight', contents: null }), null);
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

test('a new drawing is one record with exactly the strokes it was made of, a dot included', async t => {
  const { draw, changes, leftOut } = await open(t);
  const strokes = [[[10.12, 20.99], [33.33, 44.44], [90, 12.5]], [[200, 300], [200.01, 300]]] as const;
  for (const kind of ['pen', 'highlighter'] as const) {
    await draw(kind, strokes, { kind, colour: '#c62828', width: 4 });
    const reported = changes.splice(0);
    // Whole from the first stroke on, so nothing is lost if the app is closed in between.
    reported.forEach(change => assert.deepEqual(change, reported[0]));
    const [{ id, annotation }] = reported;
    assert.deepEqual([id, annotation?.kind, annotation?.color, annotation?.width, annotation?.strokeEdits], [kind, kind, '#c62828', 4, '']);
    assert.deepEqual(decodeStrokes(annotation?.strokes ?? ''), strokes);
  }
  assert.equal(leftOut(), 0);
});

test('undo takes back the last stroke alone, and undoing them all removes the drawing', async t => {
  const { doc, draw, changes } = await open(t);
  const steps = await draw('new', sampleStrokes);
  const whole = changes.splice(0)[0].annotation;
  for (const opId of steps.reverse()) await doc.apply({ undoOf: opId });
  assert.deepEqual(changes.splice(0).map(({ annotation }) => annotation && annotation.strokeEdits), ['2', '1;2', null]);
  assert.equal(whole?.strokes, samples.pen.strokes);
});

test('a stroke drawn here also changes when another device changes it', async t => {
  const { doc, draw, view, changes } = await open(t);
  await draw('new', sampleStrokes);
  const whole = changes.splice(0)[0].annotation!;
  await view.show(show(withStroke(withStroke(whole, 0, null), 1, { dx: 0, dy: 0, color: '#1d4ed8', width: 2 })));
  const { annotations } = await doc.annotations.list();
  assert.deepEqual(annotations.map(mark => [mark.nm, 'color' in mark && mark.color]).sort(), [['new/1', '#1d4ed8'], ['new/2', '#c62828']]);
  await view.show({ put: [], remove: ['new'] });
  assert.deepEqual((await doc.annotations.list()).annotations, []);
  assert.deepEqual(changes, []);
});

test('ink that is no stroke of a known drawing leaves the page again and is said to be left out', async t => {
  const { doc, page, changes, leftOut } = await open(t);
  await doc.page(page).annotations.create({ nm: 'stray', ...inkFields({ kind: 'pen', colour: '#c62828', width: 2 }, sampleStrokes[0]) });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual([changes, leftOut(), (await doc.annotations.list()).annotations], [[], 1, []]);
});

test('one drag of the eraser over a moved drawing and another one is stored, and undone in one step', async t => {
  const { doc, view, changes, ref } = await open(t);
  const moved = withStroke(samples.pen, 0, { dx: 5, dy: 9, color: '#112233', width: 2 });
  const last = withStroke(withStroke(samples.highlighter, 0, null), 1, null);
  await view.show(show(moved, last));
  const { opId } = await doc.apply({ ops: await Promise.all(['pen/0', 'pen/1', 'highlighter/2'].map(async name => ({ type: 'annotations.delete' as const, ref: await ref(name) }))) }).then(({ meta }) => meta);
  const byId = () => Object.fromEntries(changes.splice(0).map(({ id, annotation }) => [id, annotation]));
  assert.deepEqual(byId(), { pen: withStroke(withStroke(samples.pen, 0, null), 1, null), highlighter: null });
  await doc.apply({ undoOf: opId });
  assert.deepEqual(byId(), { pen: moved, highlighter: last });
});

/** One black pixel. */
const image = new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' });

test('a picture shows once its image is on this device, and comes back moved and with its note', async t => {
  for (const rotation of [0, 90]) {
    const { view, changes, doc, page, ref, update, pictures, bring } = await open(t, rotation);
    await view.show(show(samples.picture));
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(pictures.missing(), [samples.picture]);
    await view.show(show(samples.comment));
    await bring('image', image);
    assert.deepEqual(pictures.missing(), []);
    assert.deepEqual((await doc.annotations.list()).annotations.map(({ subtype }) => subtype), ['stamp', 'text'], 'marks made after it stay over it');
    assert.deepEqual(changes, []);
    const box = { x: 50, y: 60, width: 80, height: 40 };
    await update('picture', { box, contents: 'Look here' } as AnnotationPatch);
    assert.deepEqual(changes.splice(0), [{ id: 'picture', annotation: { ...samples.picture, geometry: { box }, text: 'Look here' } }]);
    await view.show(show({ ...samples.picture, text: 'From another device' }));
    assert.equal((await doc.annotations.list()).annotations[0].contents, 'From another device');
    await doc.page(page).annotations.delete(await ref('picture'));
    assert.deepEqual(changes, [{ id: 'picture', annotation: null }]);
  }
});

test('a picture deleted while its image is missing doesn’t appear when the image arrives', async t => {
  const { view, doc, pictures, bring } = await open(t);
  await view.show(show(samples.picture));
  await view.show({ put: [], remove: ['picture'] });
  await bring('image', image);
  assert.deepEqual(pictures.missing(), []);
  assert.deepEqual((await doc.annotations.list()).annotations, []);
});

test('a new picture is reported with its image, and undoing its deletion brings it back', async t => {
  const { view, doc, page, changes, pictures } = await open(t);
  const { bytes } = await pictures.make('new', image);
  const box = { x: 10, y: 20, width: 30, height: 30 };
  const { annotation } = await doc.page(page).annotations.create({ subtype: 'stamp', nm: 'new', box, fit: 'contain' }, { resources: { appearance: bytes.slice() } });
  const [made] = changes.splice(0);
  assert.equal(made.annotation?.kind, 'picture');
  assert.equal(made.annotation?.imageId, pictures.imageOf('new'));
  assert.deepEqual(made.annotation?.geometry, { box });
  assert.equal(pictures.unsaved(made.annotation!.imageId)?.size, image.size);
  await view.show({ put: [], remove: [] });
  const { meta } = await doc.page(page).annotations.delete(annotation.ref);
  await doc.apply({ undoOf: meta.opId! });
  assert.deepEqual(changes, [{ id: 'new', annotation: null }, { id: 'new', annotation: made.annotation }]);
});

test('a stroke that became a shape is replaced in one step, and Undo brings the stroke back', async t => {
  const { doc, page, draw, changes } = await open(t);
  const style = { kind: 'pen', colour: '#c62828', width: 2 } as const, box = { x: 100, y: 100, width: 120, height: 80 };
  // The library draws the line inside the box, so a line where the pen was needs a box half its width further out.
  const around = { x: 99, y: 99, width: 122, height: 82 };
  for (const [kind, id] of [['rectangle', 'a'], ['ellipse', 'b']] as const) {
    await draw(id, [[[100, 100], [220, 101], [219, 180], [100, 100]]], style);
    const [{ annotation: drawn }] = changes.splice(0);
    const stroke = (await doc.annotations.list()).annotations.find(({ nm }) => nm === strokeName(id, 0))!;
    const { meta } = await doc.apply({ ops: [{ type: 'annotations.delete', ref: stroke.ref }, { type: 'annotations.create', page, data: shapeFields(kind, style, box) }] });
    const shape = changes.find(change => change.id !== id)?.annotation;
    assert.deepEqual([shape?.kind, shape?.geometry, shape?.color, shape?.width], [kind, { box: around }, '#c62828', 2]);
    assert.equal(changes.splice(0).find(change => change.id === id)?.annotation, null);
    await doc.apply({ undoOf: meta.opId! });
    assert.deepEqual(changes.find(change => change.id === id)?.annotation?.strokes, drawn!.strokes);
    assert.equal(changes.splice(0).find(change => change.id === shape!.id)?.annotation, null);
  }
});
