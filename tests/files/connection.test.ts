import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const platform = { native: true };
Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
Object.assign(globalThis, { transferPlatform: platform });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => globalThis.transferPlatform.native };');
  return nextLoad(url, context);
} });
const { FileTransfersRow } = await import('../../src/shared/features/files/components/FileTransfersRow');
const { transferAllowed } = await import('../../src/shared/features/files/transfers/connection');
const { setTransferPreference, subscribeTransferPreference, transferPreference } = await import('../../src/shared/shell/devicePreferences');
hook.deregister();

test('transfers go ahead on Wi‑Fi, wait or ask on mobile data when Wi‑Fi only is set, and stop offline', () => {
  assert.equal(transferAllowed('wifi', 'wifi'), 'yes');
  assert.equal(transferAllowed('wifi', 'unknown'), 'yes');
  assert.equal(transferAllowed('wifi', 'cellular'), 'ask');
  assert.equal(transferAllowed('any', 'cellular'), 'yes');
  assert.equal(transferAllowed('any', 'none'), 'offline');
});

test('file transfers default to Wi‑Fi only and remember Any connection', () => {
  assert.equal(transferPreference(), 'wifi');
  setTransferPreference('any');
  assert.equal(transferPreference(), 'any');
  setTransferPreference('wifi');
  assert.equal(transferPreference(), 'wifi');
});

test('changing File transfers is heard at once, so waiting uploads can start', () => {
  const heard: string[] = [];
  const stop = subscribeTransferPreference(() => heard.push(transferPreference()));
  setTransferPreference('any');
  stop();
  setTransferPreference('wifi');
  assert.deepEqual(heard, ['any']);
});

test('the File transfers setting shows on Android only', () => {
  const render = () => renderToStaticMarkup(createElement(FileTransfersRow, { presentation: 'sheet' }));
  platform.native = true;
  assert.match(render(), /File transfers/);
  assert.match(render(), /Wi‑Fi only/);
  platform.native = false;
  assert.equal(render(), '');
});
