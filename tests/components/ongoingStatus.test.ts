import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { setOngoingStatus, useOngoingStatus } from '../../src/shared/shell/devicePreferences';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { TaskStatusChips } = await import('../../src/shared/features/tasks/components/TaskActionMenu');
const { TaskListResults } = await import('../../src/shared/features/entries/components/TaskListResults');
cssHook.deregister();

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const shown = () => renderToStaticMarkup(createElement(function Shown() { return String(useOngoingStatus()); }));
const chips = (status: 'pending' | 'ongoing' | 'done') =>
  (renderToStaticMarkup(createElement(TaskStatusChips, { status, onAction() {} })).match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [])
    .map(button => [button.replace(/<[^>]*>/g, ''), button.includes('aria-checked="true"')]);

test('Ongoing is on until it is turned off, and stays off on this device', () => {
  assert.equal(shown(), 'true');
  setOngoingStatus(false);
  assert.equal(shown(), 'false');
  assert.equal(saved.size, 1);
  setOngoingStatus(true);
  assert.equal(shown(), 'true');
});

test('with Ongoing off, task details offer Pending and Done, and an ongoing task reads as Pending', () => {
  setOngoingStatus(false);
  assert.deepEqual(chips('ongoing'), [['Pending', true], ['Done', false]]);
  setOngoingStatus(true);
  assert.deepEqual(chips('ongoing'), [['Pending', false], ['Ongoing', true], ['Done', false]]);
});

test('the Ongoing tab is left out while Ongoing is off', () => {
  const controls = { query: { status: 'loading' as const }, data: { tasks: [], events: [], modules: [] }, entries: [], now: new Date(),
    tab: 'all' as const, ongoing: false, setTab() {}, retry() {} } as unknown as Parameters<typeof TaskListResults>[0]['controls'];
  const html = renderToStaticMarkup(createElement(TaskListResults, { controls, presentation: 'dialog' }));
  assert.match(html, />Pending</);
  assert.doesNotMatch(html, />Ongoing</);
});
