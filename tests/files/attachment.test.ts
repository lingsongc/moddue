import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import {
  attachmentRecordSchema, attachmentVersionRecordSchema, fileKind, newFileError,
  type AttachmentRecord, type AttachmentVersionRecord,
} from '../../src/shared/features/files/domain/attachment';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { createTestDriver } from '../helpers/sqliteDriver';

const attachment: AttachmentRecord = { schemaVersion: 1, id: 'attachment-1', appDataId: 'app-data-1', moduleId: null, filename: 'lecture-1.pdf' };
const version: AttachmentVersionRecord = {
  schemaVersion: 1, id: 'attachment-version-1', appDataId: 'app-data-1', attachmentId: 'attachment-1', mimeType: 'application/pdf',
  byteSize: 1024, contentHash: { algorithm: 'sha256', value: 'a'.repeat(64) }, contentRef: 'binary-1', createdAt: '2026-11-17T02:00:00Z',
};
const limit = 52_428_800;

test('accepted types up to 50 MB are allowed, others are refused with a reason', () => {
  for (const type of ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']) {
    assert.equal(newFileError({ type, size: 1 }), null);
    assert.equal(newFileError({ type, size: limit }), null);
  }
  assert.equal(newFileError({ type: 'text/plain', size: 10 }), 'Moddue can add PDF, PNG, JPEG and WebP files.');
  assert.equal(newFileError({ type: 'application/pdf', size: limit + 1 }), 'Files can be up to 50 MB.');
  assert.equal(newFileError({ type: 'application/pdf', size: 0 }), 'This file is empty.');
});

test('file kind comes from the MIME type', () => {
  assert.equal(fileKind('application/pdf'), 'pdf');
  assert.equal(fileKind('image/webp'), 'image');
  assert.equal(fileKind('text/plain'), 'other');
});

test('attachment and version records follow their schemas', () => {
  assert.ok(v.is(attachmentRecordSchema, attachment));
  assert.ok(v.is(attachmentRecordSchema, { ...attachment, moduleId: 'module-1' }));
  assert.ok(!v.is(attachmentRecordSchema, { ...attachment, filename: '  ' }));
  assert.ok(v.is(attachmentVersionRecordSchema, version));
  assert.ok(!v.is(attachmentVersionRecordSchema, { ...version, contentHash: { algorithm: 'sha256', value: 'xyz' } }));
  assert.ok(!v.is(attachmentVersionRecordSchema, { ...version, byteSize: -1 }));
});

test('the record store keeps attachments and versions, and a version never changes file', async () => {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const [{ id: appDataId }] = await db.query('SELECT id FROM app_data') as { id: string }[];
  const store = await createRecordDocumentStore(db, { appDataId, generation: 1 });
  await store.saveAll([
    { requestId: 'a', type: 'attachment', id: attachment.id, command: { kind: 'create', record: { ...attachment, appDataId } } },
    { requestId: 'b', type: 'attachmentVersion', id: version.id, command: { kind: 'create', record: { ...version, appDataId } } },
  ]);
  assert.deepEqual((await store.list('attachmentVersion', attachment.id)).map(view => view.record.id), [version.id]);
  const stored = await store.read('attachmentVersion', version.id);
  await assert.rejects(store.save({ requestId: 'c', type: 'attachmentVersion', id: version.id,
    command: { kind: 'change', context: stored!.bytes, edit: { kind: 'patch', fields: { attachmentId: 'other' } } } }));
  await db.close();
});
