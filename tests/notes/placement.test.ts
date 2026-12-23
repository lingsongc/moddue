import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlacement, type FolderState } from '../../src/shared/sync/placement';

const folder = (id: string, parentFolderId: string | null = null, extra: Partial<FolderState> = {}): FolderState =>
  ({ id, moduleId: 'm', parentFolderId, name: id, deleted: false, ...extra });
const none = new Set<string>();
const ids = (folders: FolderState[]) => folders.map(item => item.id);

test('a note in a deleted folder’s subfolder counts as deleted', () => {
  const placement = createPlacement(none, [folder('top', null, { deleted: true }), folder('sub', 'top'), folder('beside')]);
  assert.equal(placement.isDeleted({ moduleId: 'm', folderId: 'sub' }), true);
  assert.equal(placement.isDeleted({ moduleId: 'm', folderId: 'beside' }), false);
});

test('everything in a deleted module counts as deleted', () => {
  const placement = createPlacement(new Set(['m']), [folder('top')]);
  assert.equal(placement.isDeleted({ moduleId: 'm', folderId: 'top' }), true);
  assert.equal(placement.isDeleted({ moduleId: null }), false);
});

test('a folder that hasn’t arrived shows its notes at the top level', () => {
  const placement = createPlacement(none, []);
  assert.equal(placement.folderOf({ moduleId: 'm', folderId: 'later' }), null);
  assert.equal(placement.isDeleted({ moduleId: 'm', folderId: 'later' }), false);
});

test('a folder from another module counts as the top level', () => {
  const placement = createPlacement(none, [folder('elsewhere', null, { moduleId: 'x' }), folder('sub', 'elsewhere')]);
  assert.equal(placement.folderOf({ moduleId: 'm', folderId: 'elsewhere' }), null);
  assert.deepEqual(ids(placement.path({ moduleId: 'm', folderId: 'sub' })), ['sub']);
});

test('folders moved into each other show the same everywhere', () => {
  const loop = [folder('a', 'b'), folder('b', 'c'), folder('c', 'a'), folder('hanging', 'c')];
  for (const folders of [loop, [...loop].reverse()]) {
    const placement = createPlacement(none, folders);
    assert.deepEqual(ids(placement.path({ moduleId: 'm', folderId: 'a' })), ['a']);
    assert.deepEqual(ids(placement.path({ moduleId: 'm', folderId: 'b' })), ['a', 'c', 'b']);
    assert.deepEqual(ids(placement.path({ moduleId: 'm', folderId: 'hanging' })), ['a', 'c', 'hanging']);
  }
});

test('a folder can’t be moved into its own subfolder', () => {
  const placement = createPlacement(none, [folder('a'), folder('b', 'a'), folder('c', 'b'), folder('d')]);
  assert.equal(placement.wouldLoop('a', 'c'), true);
  assert.equal(placement.wouldLoop('a', 'a'), true);
  assert.equal(placement.wouldLoop('a', 'd'), false);
  assert.equal(placement.wouldLoop('c', null), false);
});
