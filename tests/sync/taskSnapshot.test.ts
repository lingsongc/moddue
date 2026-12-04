import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTaskDocument, projectTaskDocument, saveTaskDocument } from '../../src/sync/taskDocument';
import { encodeTaskSnapshot, decodeTaskSnapshot } from '../../src/sync/drive/taskSnapshot';
import { harnessSnapshotLimits } from '../helpers/driveLimits';
import { task } from './taskDocumentFixtures';

const scope = { accountSub: 'account-a', appDataId: task.appDataId, generation: 1 };
test('snapshot round-trip verifies native identity, heads, byte length and digest', async () => {
  const bytes = saveTaskDocument(createTaskDocument(task));
  const body = await encodeTaskSnapshot('file-1', scope, task.id, bytes, harnessSnapshotLimits);
  const decoded = await decodeTaskSnapshot(body, 'file-1', scope, harnessSnapshotLimits);
  assert.equal(decoded.taskId, 'task-a');
  assert.deepEqual(decoded.view.record, task);
  assert.deepEqual(decoded.bytes, bytes);
  const envelope = JSON.parse(body);
  assert.equal(envelope.nativeLength, bytes.length);
  assert.match(envelope.digest, /^[0-9a-f]{64}$/);
  for (const mutation of [
    { taskId: 'another-task' }, { heads: ['f'.repeat(64)] }, { nativeLength: bytes.length + 1 },
    { digest: '0'.repeat(64) }, { generation: 2 }, { appDataId: 'another-dataset' }, { publicationId: 'another-file' },
  ]) await assert.rejects(decodeTaskSnapshot(JSON.stringify({ ...envelope, ...mutation }), 'file-1', scope, harnessSnapshotLimits));
});

test('future/invalid/oversized snapshots never become trusted native data', async () => {
  const bytes = saveTaskDocument(createTaskDocument(task));
  const body = await encodeTaskSnapshot('file-1', scope, task.id, bytes, harnessSnapshotLimits);
  await assert.rejects(decodeTaskSnapshot(JSON.stringify({ ...JSON.parse(body), version: 2 }), 'file-1', scope, harnessSnapshotLimits), /unsupported/i);
  await assert.rejects(decodeTaskSnapshot(body, 'file-1', scope, { ...harnessSnapshotLimits, envelopeBytes: 10 }), /limit/i);
  await assert.rejects(encodeTaskSnapshot('file-1', scope, task.id, bytes, { ...harnessSnapshotLimits, nativeBytes: 10 }), /limit/i);
  await assert.rejects(decodeTaskSnapshot(body, 'file-1', scope, { ...harnessSnapshotLimits, projectedBytes: 10 }), /limit/i);
  await assert.rejects(decodeTaskSnapshot('{', 'file-1', scope, harnessSnapshotLimits), /invalid/i);
  const corrupt = { ...JSON.parse(body), native: '!!!!' };
  await assert.rejects(decodeTaskSnapshot(JSON.stringify(corrupt), 'file-1', scope, harnessSnapshotLimits));
  assert.equal(projectTaskDocument(createTaskDocument(task)).record.title, 'Read chapter');
});
