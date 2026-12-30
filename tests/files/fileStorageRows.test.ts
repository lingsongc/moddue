import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const state = { account: { status: 'disconnected' } as unknown, query: { status: 'loaded', value: { totalBytes: 671088640, offlineBytes: 209715200, onlyHereBytes: 0 } } as unknown };
Object.assign(globalThis, { storageRows: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/localQueries.tsx')) return mock('export function useLocalQuery() { return { query: globalThis.storageRows.query, retry() {} }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const contentCache = {};');
  if (url.endsWith('/accountConnectionStore.ts')) return mock('export const accountConnection = { getState: () => globalThis.storageRows.account, subscribe: () => () => {} };');
  if (url.endsWith('/syncNowStore.ts')) return mock('export const syncNow = { getState: () => ({ status: "idle" }), subscribe: () => () => {} };');
  if (url.endsWith('/downloadStore.ts')) return mock('export const connectedDrive = async () => null;');
  return nextLoad(url, context);
} });
const { DriveSpaceRow, FileStorageRows, clearedMessage, driveSpaceShown } = await import('../../src/shared/features/files/components/FileStorageRows');
hook.deregister();

const render = () => renderToStaticMarkup(createElement(FileStorageRows));

test('Storage shows how much space files use, with the available-offline part, and offers Clear downloaded files', () => {
  const html = render();
  assert.match(html, />Storage</);
  assert.match(html, /Files on this device/);
  assert.match(html, /640.0 MB · 200.0 MB available offline/);
  assert.match(html, /Clear downloaded files/);
});

test('with nothing available offline only the total is shown', () => {
  state.query = { status: 'loaded', value: { totalBytes: 1024, offlineBytes: 0, onlyHereBytes: 0 } };
  const html = render();
  assert.match(html, /1 KB/);
  assert.doesNotMatch(html, /available offline/);
});

test('Clear downloaded files says how much it freed, and when nothing could go because files aren’t in Google Drive yet', () => {
  assert.equal(clearedMessage(1536, { totalBytes: 0, offlineBytes: 0, onlyHereBytes: 0 }), 'Cleared 2 KB.');
  assert.equal(clearedMessage(0, { totalBytes: 0, offlineBytes: 0, onlyHereBytes: 0 }), 'Nothing to clear.');
  assert.equal(clearedMessage(0, { totalBytes: 2048, offlineBytes: 0, onlyHereBytes: 2048 }),
    'Nothing to clear. Files that aren’t in Google Drive yet stay on this device.');
});

test('Google Drive space shows only with an account: the size, checking, or that it couldn’t be checked', () => {
  const row = (space: number | 'checking' | 'failed') => renderToStaticMarkup(createElement(DriveSpaceRow, { space }));
  assert.match(row(671088640), /Google Drive space.*640\.0 MB/);
  assert.match(row('checking'), /Checking…/);
  assert.match(row('failed'), /Couldn’t check/);
  assert.doesNotMatch(render(), /Google Drive space/);
});

test('Google Drive space is never another account’s, and waits for a new account’s first sync', () => {
  const connected = (sub: string) => ({ status: 'connected' as const, account: { sub, email: 'a@x.com' } });
  assert.equal(driveSpaceShown(connected('a'), { sub: 'a', space: 42 }, 'done'), 42);
  assert.equal(driveSpaceShown(connected('b'), { sub: 'a', space: 42 }, 'done'), 'checking');
  assert.equal(driveSpaceShown(connected('a'), { sub: 'a', space: 'not-synced' }, 'idle'), 'checking');
  assert.equal(driveSpaceShown(connected('a'), { sub: 'a', space: 'not-synced' }, 'running'), 'checking');
  assert.equal(driveSpaceShown(connected('a'), { sub: 'a', space: 'not-synced' }, 'error'), 'failed');
  assert.equal(driveSpaceShown({ ...connected('a'), status: 'reconnect' }, { sub: 'a', space: 42 }, 'done'), 'failed');
  assert.equal(driveSpaceShown({ status: 'disconnected' }, { sub: 'a', space: 42 }, 'idle'), null);
});

test('Account offers to allow Drive files only while they are known not to be allowed', () => {
  const account = { sub: 'a', email: 'a@x.com' };
  const shown = (fileAccess?: boolean) => {
    state.account = { status: 'connected', account, ...(fileAccess !== undefined && { fileAccess }) };
    return /Drive file access, Not allowed/.test(render());
  };
  assert.deepEqual([shown(false), shown(true), shown()], [true, false, false]);
});
