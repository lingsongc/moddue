import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { filePath, go, readFileRoute } from '../../src/shared/shell/navigation';
import { createFileView, viewFile } from '../../src/shared/shell/fileView';

// A browser's history and address, with Back arriving later as it does there.
const entries: { path: string; state: unknown }[] = [];
let at = 0;
const listeners = new Set<() => void>();
const location = { get pathname() { return entries[at].path; } };
const history = {
  get state() { return entries[at].state; },
  pushState(state: unknown, _: string, path: string) { entries.splice(++at, Infinity, { path, state }); },
  replaceState(state: unknown, _: string, path: string) { entries[at] = { path, state }; },
  // Slower than a save that finishes at once.
  forward() { setTimeout(() => { if (at < entries.length - 1) { at += 1; listeners.forEach(listener => listener()); } }, 5); },
  back() { queueMicrotask(() => { if (at > 0) { at -= 1; listeners.forEach(listener => listener()); } }); },
};
Object.assign(globalThis, { location, history, dispatchEvent: () => { listeners.forEach(listener => listener()); return true; },
  PopStateEvent: class extends Event {} });
const start = (path: string, state: unknown = null) => { entries.splice(0, Infinity, { path, state }); at = 0; };
beforeEach(() => { listeners.clear(); start('/tasks'); });

function shell() {
  const view = createFileView();
  const changes: { fileId: string | null; pageStays: boolean }[] = [];
  listeners.add(() => { changes.push(view.changed()); });
  return { view, changes };
}

test('a file’s address holds its ID, and a blank or malformed one opens nothing', () => {
  const id = 'file /?#%大学';
  assert.equal(readFileRoute(filePath(id)), id);
  for (const path of ['/files', '/files/', '/files/%', '/files/%20', '/files/a/b', '/notes/files']) assert.equal(readFileRoute(path), null, path);
});

test('opening a file keeps what the page’s entry holds, such as its module', () => {
  start('/module', { moduleId: 'cs' });
  viewFile('f1');
  assert.equal(location.pathname, '/files/f1');
  assert.deepEqual(history.state, { moduleId: 'cs', openedInApp: true });
});

test('opening and closing a file leave the page below as it was', async () => {
  start('/add-task', { openedInApp: true });
  const { view, changes } = shell();
  viewFile('f1');
  view.close();
  await Promise.resolve();
  assert.equal(location.pathname, '/add-task');
  assert.deepEqual(changes, [{ fileId: 'f1', pageStays: true }, { fileId: null, pageStays: true }]);
});

test('closing twice before the browser answers goes back once', async () => {
  start('/notes');
  const { view } = shell();
  go('/tasks');
  viewFile('f1');
  view.close();
  view.close();
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(location.pathname, '/tasks');
});

test('a file opened from its address closes to Notes', () => {
  start('/files/f1');
  const { view, changes } = shell();
  view.close();
  assert.equal(location.pathname, '/notes');
  assert.equal(entries.length, 1);
  assert.deepEqual(changes, [{ fileId: null, pageStays: false }]);
});

test('leaving a file for a page other than the one below shows that page', () => {
  start('/module', { moduleId: 'cs' });
  const { changes } = shell();
  viewFile('f1');
  entries[0] = { path: '/module', state: { moduleId: 'maths' } };
  at = 0;
  listeners.forEach(listener => listener());
  assert.deepEqual(changes.at(-1), { fileId: null, pageStays: false });
});

test('moving between pages is never mistaken for closing a file', () => {
  const { changes } = shell();
  go('/calendar');
  go('/tasks');
  assert.deepEqual(changes.map(change => change.pageStays), [false, false]);
});

test('Back stays on a file that still needs an answer, and leaves once it is given', async () => {
  const { view, changes } = shell();
  viewFile('f1');
  let asked = 0;
  view.guard(() => { asked += 1; return true; });
  history.back();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual([location.pathname, asked, changes.at(-1)], ['/files/f1', 1, { fileId: 'f1', pageStays: true }]);
  view.close();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual([location.pathname, asked, changes.at(-1)], ['/tasks', 1, { fileId: null, pageStays: true }]);
});

for (const state of [null, { openedInApp: true }]) {
  test(`a save that finishes just after Back still ends on the page below${state ? ', itself opened in the app' : ''}`, async () => {
    start('/tasks');
    const { view, changes } = shell();
    go('/notes', false, state);
    viewFile('f1');
    let mustStay = true;
    view.guard(() => {
      if (!mustStay) return false;
      mustStay = false;
      queueMicrotask(() => view.close());
      return true;
    });
    history.back();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([location.pathname, history.state, changes.at(-1)], ['/notes', state, { fileId: null, pageStays: true }]);
    assert.equal(entries[0].path, '/tasks');
  });
}
