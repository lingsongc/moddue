import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const state = { query: { status: 'loaded', value: { totalBytes: 671088640, offlineBytes: 209715200, onlyHereBytes: 0 } } as unknown };
Object.assign(globalThis, { storageRows: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/localQueries.tsx')) return mock('export function useLocalQuery() { return { query: globalThis.storageRows.query, retry() {} }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const contentCache = {};');
  return nextLoad(url, context);
} });
const { FileStorageRows, clearedMessage } = await import('../../src/shared/features/files/components/FileStorageRows');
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
