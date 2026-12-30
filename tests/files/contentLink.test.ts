import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { contentLinkRecordSchema, type ContentLinkRecord } from '../../src/shared/features/files/domain/contentLink';
import { createRecordDocument, prepareRecordChange, projectRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { recordTypes } from '../../src/shared/sync/recordKinds';
import { decodeRecordSnapshot, encodeRecordSnapshot } from '../../src/shared/sync/drive/recordSnapshot';
import type { DriveScope } from '../../src/shared/sync/drive/driveTransport';
import { harnessSnapshotLimits } from '../helpers/driveLimits';

const link: ContentLinkRecord = { schemaVersion: 1, id: 'link-1', appDataId: 'app-data-1', source: { type: 'task', id: 't' }, target: { type: 'attachment', id: 'a' } };

test('a link from a task or an event to a file is a valid record', () => {
  assert.equal(v.is(contentLinkRecordSchema, link), true);
  assert.equal(v.is(contentLinkRecordSchema, { ...link, source: { type: 'event', id: 'e' } }), true);
});

test('a link with an unknown end type is refused', () => {
  assert.equal(v.is(contentLinkRecordSchema, { ...link, source: { type: 'folder', id: 'f' } }), false);
  assert.equal(v.is(contentLinkRecordSchema, { ...link, extra: true }), false);
});

test('a link can be deleted and restored but never edited', () => {
  const doc = createRecordDocument('contentLink', link);
  const deleted = prepareRecordChange('contentLink', saveRecordDocument('contentLink', doc), { kind: 'delete' });
  assert.equal(projectRecordDocument('contentLink', deleted).deleted, true);
  const restored = prepareRecordChange('contentLink', saveRecordDocument('contentLink', deleted), { kind: 'restore' });
  assert.equal(projectRecordDocument('contentLink', restored).deleted, false);
  assert.throws(() => prepareRecordChange('contentLink', saveRecordDocument('contentLink', doc),
    { kind: 'patch', fields: { source: { type: 'event', id: 'e' } } }), /Invalid record edit/);
});

test('links travel as their own record kind', async () => {
  assert.ok(recordTypes.includes('contentLink'));
  const scope: DriveScope = { accountSub: 'account-a', appDataId: link.appDataId, generation: 1 };
  const body = await encodeRecordSnapshot('file-1', scope, { type: 'contentLink', id: link.id },
    saveRecordDocument('contentLink', createRecordDocument('contentLink', link)), harnessSnapshotLimits);
  const decoded = await decodeRecordSnapshot(body, 'file-1', scope, harnessSnapshotLimits);
  assert.equal(decoded.type, 'contentLink');
  assert.deepEqual(decoded.view.record, link);
});
