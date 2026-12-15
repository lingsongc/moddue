import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { Tabs } = await import('../../src/shared/components/Tabs/Tabs');
const { TaskListResults } = await import('../../src/shared/features/entries/components/TaskListResults');
cssHook.deregister();

test('equal-width tabs keep each name and the controlled selection', () => {
  const html = renderToStaticMarkup(createElement(Tabs, { 'aria-label': 'Status', equalWidth: true, selectedKey: 'two',
    items: [{ id: 'one', label: 'First', children: 'One panel' }, { id: 'two', label: 'Second', children: 'Two panel' }] }));
  const tabs = [...html.matchAll(/<div[^>]*role="tab"[^>]*>.*?<\/div>(?=<div[^>]*role="tab"|<\/div>)/gs)].map(([tab]) =>
    [tab.replace(/<[^>]*>/g, ''), tab.includes('aria-selected="true"')]);
  assert.deepEqual(tabs, [['First', false], ['Second', true]]);
  assert.match(html, /Two panel/);
  assert.doesNotMatch(html, /One panel/);
});

test('the task tabs use the same names as task statuses', () => {
  const controls = { query: { status: 'loading' as const }, data: { tasks: [], events: [], modules: [] }, entries: [], now: new Date(),
    tab: 'all' as const, ongoing: true, setTab() {}, retry() {} } as unknown as Parameters<typeof TaskListResults>[0]['controls'];
  const html = renderToStaticMarkup(createElement(TaskListResults, { controls, presentation: 'dialog' }));
  assert.deepEqual([...html.matchAll(/<div[^>]*role="tab"[^>]*>.*?<\/div>(?=<div[^>]*role="tab"|<\/div>)/gs)].map(([tab]) => tab.replace(/<[^>]*>/g, '')),
    ['All', 'Pending', 'Ongoing', 'Done']);
});
