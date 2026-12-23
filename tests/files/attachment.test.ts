import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import {
  attachmentRecordSchema, fileKind, newFileError,
  type AttachmentRecord,
} from '../../src/shared/features/files/domain/attachment';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { createTestDriver } from '../helpers/sqliteDriver';

const attachment: AttachmentRecord = {
  schemaVersion: 1, id: 'attachment-1', appDataId: 'app-data-1', moduleId: null, filename: 'lecture-1.pdf', mimeType: 'application/pdf',
  byteSize: 1024, sha256: 'a'.repeat(64), contentRef: 'binary-1', createdAt: '2026-11-17T02:00:00Z', folderId: null, embedded: false,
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

test('attachment records follow their schema', () => {
  assert.ok(v.is(attachmentRecordSchema, attachment));
  assert.ok(v.is(attachmentRecordSchema, { ...attachment, moduleId: 'module-1' }));
  assert.ok(!v.is(attachmentRecordSchema, { ...attachment, filename: '  ' }));
  assert.ok(!v.is(attachmentRecordSchema, { ...attachment, sha256: 'xyz' }));
  assert.ok(!v.is(attachmentRecordSchema, { ...attachment, byteSize: -1 }));
});

test('a stored file can be renamed and moved, but what describes its contents never changes', async () => {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const [{ id: appDataId }] = await db.query('SELECT id FROM app_data') as { id: string }[];
  const store = await createRecordDocumentStore(db, { appDataId, generation: 1 });
  await store.save({ requestId: 'a', type: 'attachment', id: attachment.id, command: { kind: 'create', record: { ...attachment, appDataId } } });
  const change = async (requestId: string, fields: Partial<AttachmentRecord>) => store.save({ requestId, type: 'attachment', id: attachment.id,
    command: { kind: 'change', context: (await store.read('attachment', attachment.id))!.bytes, edit: { kind: 'patch', fields } } });
  await change('b', { filename: 'renamed.pdf', moduleId: 'module-1' });
  for (const fields of [{ contentRef: 'other' }, { byteSize: 1 }, { sha256: 'b'.repeat(64) }, { mimeType: 'image/png' }]) {
    await assert.rejects(change(`c-${Object.keys(fields)[0]}`, fields));
  }
  assert.deepEqual((await store.list('attachment')).map(view => view.record),
    [{ ...attachment, appDataId, filename: 'renamed.pdf', moduleId: 'module-1' }]);
  await db.close();
});
