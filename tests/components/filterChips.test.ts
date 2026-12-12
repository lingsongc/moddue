import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.module.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  return nextLoad(url, context);
} });
const { FilterChips } = await import('../../src/shared/components/FilterChips/FilterChips');
const { TaskListControls } = await import('../../src/shared/features/tasks/components/TaskListControls');
cssHook.deregister();

const options = [{ id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'done', label: 'Completed', isDisabled: true }];

test('single-selection filter chips expose the group name, option names and selected state', () => {
  const html = renderToStaticMarkup(createElement(FilterChips, { label: 'Task filters', selectionMode: 'single',
    options, defaultSelectedKeys: ['pending'] }));
  assert.match(html, /aria-label="Task filters"/);
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  assert.equal(buttons.length, 3);
  assert.match(buttons[0], /role="radio"/);
  assert.match(buttons[0], /aria-checked="false"/);
  assert.match(buttons[0], />All</);
  assert.match(buttons[1], /aria-checked="true"/);
  assert.match(buttons[1], />Pending</);
  assert.match(buttons[2], /\bdisabled=""/);
  assert.match(buttons[2], />Completed</);
});

test('multiple-selection filter chips expose each selected value independently', () => {
  const html = renderToStaticMarkup(createElement(FilterChips, { label: 'Task filters', selectionMode: 'multiple',
    options, selectedKeys: new Set(['all', 'pending']) }));
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 2);
});

test('a disabled filter group disables all options and can start with no selection', () => {
  const html = renderToStaticMarkup(createElement(FilterChips, { label: 'Task filters', selectionMode: 'single', options, isDisabled: true }));
  assert.equal((html.match(/<button\b[^>]*\bdisabled=""/g) ?? []).length, 3);
  assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 0);
});

test('task controls expose multiple module selections, one sort choice and the next direction action', () => {
  const html = renderToStaticMarkup(createElement(TaskListControls, {
    modules: [{ schemaVersion: 1, appDataId: 'data', id: 'cs', handbookId: 'handbook', code: 'CS2040S', name: null, colour: 'sky' }],
    moduleIds: ['cs', 'general'], onModulesChange() {}, sort: 'date', onSortChange() {}, reversed: false, onDirectionChange() {},
  }));
  assert.match(html, /aria-label="Module filters"/);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 2);
  assert.match(html, /aria-label="Sort by"/);
  assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 1);
  assert.match(html, /aria-label="Sort descending"/);
  assert.doesNotMatch(html, /aria-label="Sort ascending"/);
});

test('the descending sort button offers an accessible action to return to ascending order', () => {
  const html = renderToStaticMarkup(createElement(TaskListControls, {
    modules: [], moduleIds: [], onModulesChange() {}, sort: 'name', onSortChange() {}, reversed: true, onDirectionChange() {},
  }));
  assert.match(html, /aria-label="Sort ascending"/);
  assert.doesNotMatch(html, /aria-label="Sort descending"/);
});
