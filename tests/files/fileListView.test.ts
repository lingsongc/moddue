import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { fileListView, focusAfterRemoval, formatFileSize } from '../../src/shared/features/files/fileListView';

const file = (id: string, filename: string, mimeType: string | null, createdAt: number): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: null, filename },
  version: mimeType ? { schemaVersion: 1, id: `${id}-v`, appDataId: 'data', attachmentId: id, mimeType, byteSize: 10,
    contentHash: { algorithm: 'sha256', value: 'a'.repeat(64) }, contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z' } : null,
  onDevice: true, createdAt, transfer: { kind: 'none' }, availableOffline: null,
});
const files = [file('a', 'Week 1 slides.pdf', 'application/pdf', 1), file('b', 'Whiteboard.png', 'image/png', 3),
  file('c', 'week 2 SLIDES.pdf', 'application/pdf', 2), file('d', 'Arriving.pdf', null, 4)];
const ids = (list: ListedFile[]) => list.map(item => item.attachment.id);

test('files are listed newest first', () => {
  assert.deepEqual(ids(fileListView(files, { query: '', kind: 'all' })), ['d', 'b', 'c', 'a']);
});

test('search matches the name without regard to case', () => {
  assert.deepEqual(ids(fileListView(files, { query: 'slides', kind: 'all' })), ['c', 'a']);
  assert.deepEqual(ids(fileListView(files, { query: '  WHITE ', kind: 'all' })), ['b']);
});

test('the type filter keeps PDFs or images', () => {
  assert.deepEqual(ids(fileListView(files, { query: '', kind: 'image' })), ['b']);
  assert.deepEqual(ids(fileListView(files, { query: '', kind: 'pdf' })), ['c', 'a']);
});

test('sizes read in KB or MB', () => {
  assert.equal(formatFileSize(870400), '850 KB');
  assert.equal(formatFileSize(2516582), '2.4 MB');
  assert.equal(formatFileSize(300), '1 KB');
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(1610612736), '1.5 GB');
});

test('after a file is removed, focus goes to the next file, then the previous one, then nowhere', () => {
  assert.equal(focusAfterRemoval(['a', 'b', 'c'], 'b'), 'c');
  assert.equal(focusAfterRemoval(['a', 'b', 'c'], 'c'), 'b');
  assert.equal(focusAfterRemoval(['a'], 'a'), null);
});
