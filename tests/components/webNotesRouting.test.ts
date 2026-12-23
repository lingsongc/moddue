import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pages, readWebRoute, webPathFor } from '../../src/web/pages';
import { folderPath, notePath, notesFolderPath, pathFor, placePath } from '../../src/shared/shell/navigation';

test('General and module folder links identify the folder from their URL alone', () => {
  assert.equal(notesFolderPath(), '/notes/general');
  assert.equal(notesFolderPath(null), '/notes/general');
  assert.deepEqual(readWebRoute('/notes/general'), { page: 'notes-folder' });
  assert.equal(notesFolderPath('module-123'), '/notes/module-123');
  assert.deepEqual(readWebRoute('/notes/module-123'), { page: 'notes-folder', notesModuleId: 'module-123' });
});

test('folder links preserve module IDs containing URL special characters', () => {
  const moduleId = 'module /?#%大学';
  assert.equal(notesFolderPath(moduleId), '/notes/module%20%2F%3F%23%25%E5%A4%A7%E5%AD%A6');
  assert.deepEqual(readWebRoute(notesFolderPath(moduleId)), { page: 'notes-folder', notesModuleId: moduleId });
});

test('folders and notes have addresses made from their IDs, and lists link to where an item is', () => {
  assert.deepEqual(readWebRoute(folderPath('week /3')), { page: 'notes-folder', notesFolderId: 'week /3' });
  assert.deepEqual(readWebRoute(notePath('note 1')), { page: 'note', noteId: 'note 1' });
  assert.equal(placePath({ moduleId: 'cs', folderId: 'f' }), folderPath('f'));
  assert.equal(placePath({ moduleId: 'cs', folderId: null }), notesFolderPath('cs'));
  assert.equal(placePath({ moduleId: null }), '/notes');
});

test('malformed folder links are rejected instead of opening General', () => {
  for (const path of ['/notes/', '/notes/%', '/notes/%20', '/notes/a/b', '/notes/folders/', '/notes/folders/%20', '/notes/note/%', '/notes-folder']) {
    assert.equal(readWebRoute(path), null, path);
  }
});

test('all other web pages retain their existing routes', () => {
  for (const { id } of pages.filter(page => !['notes-folder', 'note', 'module', 'general', 'handbook-edit'].includes(page.id))) {
    assert.deepEqual(readWebRoute(pathFor(id)), { page: id });
  }
  assert.equal(readWebRoute('/unknown-page'), null);
});

test('module and General pages reopen from their URLs', () => {
  assert.equal(webPathFor('general'), '/modules/general');
  assert.deepEqual(readWebRoute('/modules/general'), { page: 'general' });
  assert.equal(webPathFor('module', { moduleId: 'module-123' }), '/modules/module-123');
  assert.deepEqual(readWebRoute('/modules/module-123'), { page: 'module', moduleId: 'module-123' });
});

test('Handbook edits and a module’s class editor reopen the requested record', () => {
  assert.equal(webPathFor('handbook-edit', { handbookId: 'handbook-123' }), '/handbooks/handbook-123/edit');
  assert.deepEqual(readWebRoute('/handbooks/handbook-123/edit'), { page: 'handbook-edit', handbookId: 'handbook-123' });
  assert.equal(webPathFor('manual-timetable', { moduleId: 'module-123' }), '/manual-timetable/module-123');
  assert.deepEqual(readWebRoute('/manual-timetable/module-123'), { page: 'manual-timetable', moduleId: 'module-123' });
  assert.deepEqual(readWebRoute(webPathFor('manual-timetable')), { page: 'manual-timetable' });
});

test('detail routes preserve encoded record IDs and reject malformed addresses', () => {
  const id = 'record /?#%大学';
  for (const page of ['module', 'manual-timetable'] as const) {
    assert.deepEqual(readWebRoute(webPathFor(page, { moduleId: id })), { page, moduleId: id });
  }
  assert.deepEqual(readWebRoute(webPathFor('handbook-edit', { handbookId: id })), { page: 'handbook-edit', handbookId: id });
  for (const path of ['/modules/%', '/modules/%20', '/modules/a/b', '/handbooks/%/edit', '/handbooks/%20/edit',
    '/handbooks/a/edit/extra', '/manual-timetable/%', '/manual-timetable/%20', '/module', '/general', '/handbook-edit']) {
    assert.equal(readWebRoute(path), null, path);
  }
});
