import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteTitle, type FolderRecord, type NoteRecord } from '../../src/shared/features/notes/domain/note';
import type { AttachmentRecord } from '../../src/shared/features/files/domain/attachment';
import { createRecordDocument, prepareRecordChange, projectRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { decodeRecordSnapshot, encodeRecordSnapshot } from '../../src/shared/sync/drive/recordSnapshot';
import { initializeTaskRuntime } from '../../src/shared/sync/taskRuntime';
import { harnessSnapshotLimits } from '../helpers/driveLimits';

await initializeTaskRuntime();
const folder: FolderRecord = { schemaVersion: 1, id: 'f', appDataId: 'data', moduleId: 'm', parentFolderId: null, name: 'Lectures' };
const note: NoteRecord = { schemaVersion: 1, id: 'n', appDataId: 'data', moduleId: 'm', folderId: 'f', title: 'Week 1' };
const image: AttachmentRecord = { schemaVersion: 1, id: 'a', appDataId: 'data', moduleId: null, folderId: null, embedded: true, filename: 'a.png',
  mimeType: 'image/png', byteSize: 1, sha256: 'a'.repeat(64), contentRef: 'c', createdAt: '2026-12-01T00:00:00Z' };

test('an empty title is valid and reads as Untitled', () => {
  const view = projectRecordDocument('note', createRecordDocument('note', { ...note, title: '' }));
  assert.equal(view.record.title, '');
  assert.equal(noteTitle(view.record), 'Untitled');
  assert.equal(noteTitle(note), 'Week 1');
});

test('a folder with a blank name is refused', () => {
  assert.throws(() => createRecordDocument('folder', { ...folder, name: ' ' }));
});

test('a folder can be renamed and moved but its module never changes', () => {
  const bytes = saveRecordDocument('folder', createRecordDocument('folder', folder));
  const moved = prepareRecordChange('folder', bytes, { kind: 'patch', fields: { name: 'Labs', parentFolderId: 'other' } });
  assert.deepEqual(projectRecordDocument('folder', moved).record, { ...folder, name: 'Labs', parentFolderId: 'other' });
  assert.throws(() => prepareRecordChange('folder', bytes, { kind: 'patch', fields: { moduleId: 'x' } }), /Invalid record edit/);
});

test('notes and folders survive a Drive snapshot', async () => {
  const scope = { accountSub: 'account', appDataId: 'data', generation: 1 };
  for (const [type, record] of [['folder', folder], ['note', note]] as const) {
    const body = await encodeRecordSnapshot('file', scope, { type, id: record.id }, saveRecordDocument(type, createRecordDocument(type, record)), harnessSnapshotLimits);
    const decoded = await decodeRecordSnapshot(body, 'file', scope, harnessSnapshotLimits);
    assert.deepEqual([decoded.type, decoded.view.record], [type, record]);
  }
});

test('a file’s embedded flag can’t be edited', () => {
  const bytes = saveRecordDocument('attachment', createRecordDocument('attachment', image));
  assert.throws(() => prepareRecordChange('attachment', bytes, { kind: 'patch', fields: { embedded: false } }), /Invalid record edit/);
});
