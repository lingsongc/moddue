import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { addFilesProblem, fileListView, formatFileSize } from '../../src/shared/features/files/fileListView';

const file = (id: string, filename: string, mimeType: string, createdAt: number): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: null, filename,
    mimeType, byteSize: 10,
    sha256: 'a'.repeat(64), contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false },
  onDevice: true, createdAt, transfer: { kind: 'none' }, availableOffline: null,
});
const files = [file('a', 'Week 1 slides.pdf', 'application/pdf', 1), file('b', 'Whiteboard.png', 'image/png', 3),
  file('c', 'week 2 SLIDES.pdf', 'application/pdf', 2)];
const ids = (list: ListedFile[]) => list.map(item => item.attachment.id);

test('a refused file is named with the reason, and others refused with it are counted', () => {
  const failure = (name: string) => ({ name, error: new Error('This file is empty, so it can’t be added.') });
  assert.equal(addFilesProblem([failure('a.txt')]), 'a.txt couldn’t be added. This file is empty, so it can’t be added.');
  assert.match(addFilesProblem([failure('a.txt'), failure('b.txt'), failure('c.txt')]), /^a\.txt and 2 more couldn’t be added\./);
});

test('files are listed newest first', () => {
  assert.deepEqual(ids(fileListView(files, { query: '', kinds: [] })), ['b', 'c', 'a']);
});

test('search matches the name without regard to case', () => {
  assert.deepEqual(ids(fileListView(files, { query: 'slides', kinds: [] })), ['c', 'a']);
  assert.deepEqual(ids(fileListView(files, { query: '  WHITE ', kinds: [] })), ['b']);
});

test('type filters allow either kind, both kinds or no restriction', () => {
  assert.deepEqual(ids(fileListView(files, { query: '', kinds: ['image'] })), ['b']);
  assert.deepEqual(ids(fileListView(files, { query: '', kinds: ['pdf'] })), ['c', 'a']);
  assert.deepEqual(ids(fileListView(files, { query: '', kinds: ['pdf', 'image'] })), ['b', 'c', 'a']);
  assert.deepEqual(ids(fileListView(files, { query: 'slides', kinds: ['pdf', 'image'] })), ['c', 'a']);
  assert.deepEqual(ids(fileListView(files, { query: '', kinds: [] })), ['b', 'c', 'a']);
});

test('sizes read in KB or MB', () => {
  assert.equal(formatFileSize(870400), '850 KB');
  assert.equal(formatFileSize(2516582), '2.4 MB');
  assert.equal(formatFileSize(300), '1 KB');
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(1610612736), '1.5 GB');
});
