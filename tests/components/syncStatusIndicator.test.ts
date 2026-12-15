import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const storeHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('/syncStatusStore.ts') ? { format: 'module', shortCircuit: true,
    source: 'const status = { kind: "synced" }; export const syncStatus = { subscribe: () => () => {}, getState: () => status, getServerState: () => status };' }
    : nextLoad(url, context);
} });
const { SyncAnnouncements, SyncStatusIndicator } = await import('../../src/shared/features/account/components/SyncStatusIndicator');
storeHook.deregister();

test('the sync icon names the status without being a live region', () => {
  const html = renderToStaticMarkup(createElement(SyncStatusIndicator));
  assert.match(html, /role="img" aria-label="Sync: Synced"/);
  assert.doesNotMatch(html, /role="status"/);
});

test('sync announcements have one live region, which starts silent', () => {
  const html = renderToStaticMarkup(createElement(SyncAnnouncements));
  assert.equal((html.match(/role="status"/g) ?? []).length, 1);
  assert.equal(html.replace(/<[^>]*>/g, ''), '');
});
