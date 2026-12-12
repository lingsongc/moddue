import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pages as webPages } from '../../src/web/pages';
import { pages as appPages } from '../../src/app/pages';
import { pathFor } from '../../src/shared/shell/navigation';

test('Tasks is a web sidebar destination with a directly addressable page in both views', () => {
  const webTasks = webPages.find(page => page.id === 'tasks');
  const appTasks = appPages.find(page => page.id === 'tasks');
  assert.ok(webTasks);
  assert.ok(appTasks);
  assert.equal(webTasks.title, 'Tasks');
  assert.notEqual(webTasks.inSidebar, false);
  assert.equal(appTasks.title, 'Tasks');
  assert.equal(pathFor(webTasks.id), '/tasks');
  assert.equal(pathFor(appTasks.id), '/tasks');
});

test('Tasks leaves the app fixed navigation destinations unchanged', () => {
  assert.deepEqual(appPages.filter(page => page.inNavigation).map(page => page.id), ['home', 'calendar', 'notes', 'more']);
});
