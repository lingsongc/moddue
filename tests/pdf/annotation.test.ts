import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import * as v from 'valibot';
import { annotationKinds, annotationRecordSchema, type AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { encodeStrokes, maxDrawingPoints, type Stroke } from '../../src/shared/features/pdf/domain/strokes';
import { decodeRecordSnapshot, encodeRecordSnapshot } from '../../src/shared/sync/drive/recordSnapshot';
import { interimSnapshotLimits } from '../../src/shared/sync/drive/snapshotLimits';
import type { RecordEdit } from '../../src/shared/sync/recordDocument';
import { createRecordDocument, mergeRecordDocuments, prepareRecordChange, projectRecordDocument, saveRecordDocument, type RecordDocument } from '../../src/shared/sync/recordDocument';
import { samples } from '../helpers/annotations';

const valid = (record: unknown) => v.is(annotationRecordSchema, record);
const change = (doc: RecordDocument, edit: RecordEdit) => prepareRecordChange('annotation', saveRecordDocument('annotation', doc), edit);
const patch = (doc: RecordDocument, fields: Record<string, unknown>) => change(doc, { kind: 'patch', fields });
const view = (doc: RecordDocument) => projectRecordDocument('annotation', doc);
const drawing = (points: number, strokes = 1): Stroke[] => Array.from({ length: strokes }, (_, s) =>
  Array.from({ length: points / strokes }, (_, i) => [300 + Math.sin(i * 12.9 + s) * 250, 400 + Math.cos(i * 7.7) * 300] as const));

test('every kind of annotation is stored and read back the same', () => {
  for (const kind of annotationKinds) {
    assert.ok(valid(samples[kind]), kind);
    assert.deepEqual(view(createRecordDocument('annotation', samples[kind])).record, samples[kind]);
  }
});

test('a position that doesn’t fit the kind is refused', () => {
  const { highlight, pen, comment, textBox } = samples;
  assert.equal(valid({ ...highlight, geometry: comment.geometry }), false);
  assert.equal(valid({ ...pen, geometry: highlight.geometry }), false);
  assert.equal(valid({ ...comment, geometry: textBox.geometry }), false);
  assert.equal(valid({ ...textBox, geometry: pen.geometry }), false);
  assert.equal(valid({ ...highlight, geometry: { quads: [] } }), false);
  assert.equal(valid({ ...comment, geometry: { point: [1, 2], extra: true } }), false);
});

test('fields that belong to another kind are refused', () => {
  const { highlight, pen, comment, textBox } = samples;
  assert.equal(valid({ ...highlight, strokes: pen.strokes }), false);
  assert.equal(valid({ ...pen, strokes: null }), false);
  assert.equal(valid({ ...pen, width: null }), false);
  assert.equal(valid({ ...highlight, width: 2 }), false);
  assert.equal(valid({ ...highlight, text: 'words' }), false);
  assert.equal(valid({ ...comment, fontSize: 12 }), false);
  assert.equal(valid({ ...textBox, fontSize: null }), false);
});

test('numbers that aren’t finite, and values out of range, are refused', () => {
  const { pen, comment, textBox } = samples;
  assert.equal(valid({ ...comment, geometry: { point: [Number.NaN, 1] } }), false);
  assert.equal(valid({ ...comment, geometry: { point: [1, Number.POSITIVE_INFINITY] } }), false);
  assert.equal(valid({ ...textBox, geometry: { box: { x: 0, y: 0, width: 0, height: 10 } } }), false);
  assert.equal(valid({ ...pen, width: Number.POSITIVE_INFINITY }), false);
  assert.equal(valid({ ...pen, width: 0 }), false);
  assert.equal(valid({ ...comment, opacity: 1.5 }), false);
  assert.equal(valid({ ...comment, color: 'red' }), false);
  assert.equal(valid({ ...comment, page: -1 }), false);
  assert.equal(valid({ ...comment, page: 0.5 }), false);
});

test('erased strokes must exist, once each, and leave something drawn', () => {
  const erase = (erased: unknown) => valid({ ...samples.pen, geometry: { dx: 0, dy: 0, erased } });
  assert.equal(erase([0, 2]), true);
  assert.equal(erase([3]), false);
  assert.equal(erase([-1]), false);
  assert.equal(erase([1, 1]), false);
  assert.equal(erase([0.5]), false);
  assert.equal(erase([0, 1, 2]), false);
});

test('malformed strokes and anything over the limits are refused', () => {
  assert.equal(valid({ ...samples.pen, strokes: '1,2,3' }), false);
  assert.equal(valid({ ...samples.pen, strokes: encodeStrokes(drawing(maxDrawingPoints)) }), true);
  assert.equal(valid({ ...samples.pen, strokes: encodeStrokes(drawing(maxDrawingPoints + 1)) }), false);
  assert.equal(valid({ ...samples.comment, text: 'a'.repeat(10_000) }), true);
  assert.equal(valid({ ...samples.comment, text: 'a'.repeat(10_001) }), false);
});

test('what an annotation is, and its drawn line, can never be edited', () => {
  const doc = createRecordDocument('annotation', samples.pen);
  for (const fields of [{ strokes: samples.highlighter.strokes }, { kind: 'highlighter' }, { page: 2 }, { attachmentId: 'other' }, { createdAt: '2027-01-01T00:00:00Z' }]) {
    assert.throws(() => patch(doc, fields), /Invalid record edit/);
  }
  assert.throws(() => patch(doc, { geometry: samples.comment.geometry }));
  assert.throws(() => patch(doc, { text: 'on a drawing' }));
});

test('two devices changing the colour and the position both keep their change', () => {
  const doc = createRecordDocument('annotation', samples.pen);
  const moved = { dx: 12.5, dy: -3, erased: [1] };
  const merged = view(mergeRecordDocuments('annotation', patch(doc, { color: '#00aa88' }), patch(doc, { geometry: moved })));
  assert.deepEqual([merged.record.color, merged.record.geometry, merged.conflicts], ['#00aa88', moved, {}]);
});

test('two devices moving one annotation settle on the same whole position', () => {
  const doc = createRecordDocument('annotation', samples.textBox);
  const boxes = [{ x: 1, y: 2, width: 30, height: 40 }, { x: 5, y: 6, width: 70, height: 80 }];
  const [left, right] = boxes.map(box => patch(doc, { geometry: { box } }));
  const one = view(mergeRecordDocuments('annotation', left, right)), other = view(mergeRecordDocuments('annotation', right, left));
  assert.deepEqual(one.record.geometry, other.record.geometry);
  assert.ok(boxes.some(box => isDeepStrictEqual({ box }, one.record.geometry)));
});

test('two devices writing different text keep both, as plain text', () => {
  const doc = createRecordDocument('annotation', samples.comment);
  const merged = view(mergeRecordDocuments('annotation', patch(doc, { text: 'from A' }), patch(doc, { text: 'from B' })));
  assert.deepEqual(merged.conflicts, { text: ['from A', 'from B'] });
  assert.ok(['from A', 'from B'].includes(merged.record.text));
});

test('deleting on one device beats an edit on another, and restoring keeps the edit', () => {
  const doc = createRecordDocument('annotation', samples.comment);
  const merged = mergeRecordDocuments('annotation', change(doc, { kind: 'delete' }), patch(doc, { text: 'edited meanwhile' }));
  assert.equal(view(merged).deleted, true);
  const restored = view(change(merged, { kind: 'restore' }));
  assert.deepEqual([restored.deleted, restored.record.text], [false, 'edited meanwhile']);
});

test('the largest drawing still syncs after being moved and erased 500 times', async () => {
  const record: AnnotationRecord = { ...samples.pen, strokes: encodeStrokes(drawing(maxDrawingPoints, 500)) };
  let doc = createRecordDocument('annotation', record);
  const erased: number[] = [];
  for (let i = 0; i < 499; i++) {
    erased.push(i);
    doc = patch(doc, { geometry: { dx: i * 1.37, dy: -i * 0.83, erased: [...erased] } });
  }
  const scope = { accountSub: 'account-a', appDataId: record.appDataId, generation: 1 };
  const body = await encodeRecordSnapshot('file-1', scope, { type: 'annotation', id: record.id }, saveRecordDocument('annotation', doc), interimSnapshotLimits);
  const received = await decodeRecordSnapshot(body, 'file-1', scope, interimSnapshotLimits);
  assert.deepEqual(received.view.record, { ...record, geometry: { dx: 498 * 1.37, dy: -498 * 0.83, erased } });
});
