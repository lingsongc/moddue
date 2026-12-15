import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTaskDocument, saveTaskDocument } from '../helpers/taskDocuments';
import { createRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { decodeRecordSnapshot, encodeRecordSnapshot } from '../../src/shared/sync/drive/recordSnapshot';
import { harnessSnapshotLimits } from '../helpers/driveLimits';
import { task } from './taskDocumentFixtures';

const scope = { accountSub: 'account-a', appDataId: task.appDataId, generation: 1 };
const key = { type: 'task' as const, id: task.id };

test('snapshot round-trip verifies native identity, heads, byte length and digest', async () => {
  const bytes = saveTaskDocument(createTaskDocument(task));
  const body = await encodeRecordSnapshot('file-1', scope, key, bytes, harnessSnapshotLimits);
  const decoded = await decodeRecordSnapshot(body, 'file-1', scope, harnessSnapshotLimits);
  assert.deepEqual([decoded.type, decoded.id], ['task', 'task-a']);
  assert.deepEqual(decoded.view.record, task);
  assert.deepEqual(decoded.bytes, bytes);
  const envelope = JSON.parse(body);
  assert.equal(envelope.nativeLength, bytes.length);
  assert.match(envelope.digest, /^[0-9a-f]{64}$/);
  for (const mutation of [
    { entityId: 'another-task' }, { entity: 'module' }, { entity: 'unknown' }, { heads: ['f'.repeat(64)] }, { nativeLength: bytes.length + 1 },
    { digest: '0'.repeat(64) }, { generation: 2 }, { appDataId: 'another-dataset' }, { publicationId: 'another-file' },
  ]) await assert.rejects(decodeRecordSnapshot(JSON.stringify({ ...envelope, ...mutation }), 'file-1', scope, harnessSnapshotLimits));
});

test('an academic record travels in the same snapshot format', async () => {
  const handbook = {
    schemaVersion: 1 as const, id: 'handbook', appDataId: task.appDataId, name: 'AY2026/27 · Semester 1', educationLevel: 'university' as const,
    studyYear: 2, academicPeriod: 'semester-1' as const, academicYear: '2026/27', institution: null, programmeOrLevel: null,
    startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
  };
  const bytes = saveRecordDocument('handbook', createRecordDocument('handbook', handbook));
  const body = await encodeRecordSnapshot('file-2', scope, { type: 'handbook', id: 'handbook' }, bytes, harnessSnapshotLimits);
  const decoded = await decodeRecordSnapshot(body, 'file-2', scope, harnessSnapshotLimits);
  assert.deepEqual([decoded.type, decoded.view.record], ['handbook', handbook]);
});

test('future/invalid/oversized snapshots never become trusted native data', async () => {
  const bytes = saveTaskDocument(createTaskDocument(task));
  const body = await encodeRecordSnapshot('file-1', scope, key, bytes, harnessSnapshotLimits);
  await assert.rejects(decodeRecordSnapshot(JSON.stringify({ ...JSON.parse(body), version: 2 }), 'file-1', scope, harnessSnapshotLimits), /unsupported/i);
  await assert.rejects(decodeRecordSnapshot(body, 'file-1', scope, { ...harnessSnapshotLimits, envelopeBytes: 10 }), /limit/i);
  await assert.rejects(encodeRecordSnapshot('file-1', scope, key, bytes, { ...harnessSnapshotLimits, nativeBytes: 10 }), /limit/i);
  await assert.rejects(decodeRecordSnapshot(body, 'file-1', scope, { ...harnessSnapshotLimits, projectedBytes: 10 }), /limit/i);
  await assert.rejects(decodeRecordSnapshot('{', 'file-1', scope, harnessSnapshotLimits), /invalid/i);
  const corrupt = { ...JSON.parse(body), native: '!!!!' };
  await assert.rejects(decodeRecordSnapshot(JSON.stringify(corrupt), 'file-1', scope, harnessSnapshotLimits));
});
