import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/DialogOrSheet.tsx')) return mock(`import { createElement } from 'react';
    export function DialogOrSheet({ title, children, footer }) { return createElement('section', { 'aria-label': title }, createElement('h2', null, title), children, footer); }`);
  return nextLoad(url, context);
} });
const { ChecklistDialog, selectionChanges } = await import('../../src/shared/features/files/components/ChecklistDialog');
hook.deregister();

const render = (items: { id: string; label: string; detail: string }[], checked: string[]) => renderToStaticMarkup(createElement(ChecklistDialog, {
  presentation: 'dialog', title: 'Link to tasks and events', searchLabel: 'Search tasks and events', items, checked: new Set(checked),
  emptyText: 'No tasks or events yet', noMatchText: 'No tasks or events match', problem: null, onToggle() {}, onClose() {},
}));

test('the choices are a list that allows several, each named by its label and selected when linked', () => {
  const html = render([{ id: 'a', label: 'Assignment 2', detail: 'CS2040S · Task' }, { id: 'b', label: 'Talk', detail: 'CS2040S · Event' }], ['b']);
  assert.match(html, /aria-label="Link to tasks and events"/);
  assert.match(html, /placeholder="Search tasks and events"/);
  assert.match(html, /role="listbox"[^>]*aria-multiselectable="true"|aria-multiselectable="true"[^>]*role="listbox"/);
  const options = [...html.matchAll(/<div[^>]*role="option"[^>]*>/g)].map(match => match[0]);
  assert.equal(options.length, 2);
  assert.match(options[0], /aria-selected="false"/);
  assert.match(options[1], /aria-selected="true"/);
  assert.match(html, /Assignment 2/);
  assert.match(html, /CS2040S · Event/);
  assert.match(html, />Done</);
});

test('changing the selection reports only the choices that changed', () => {
  assert.deepEqual(selectionChanges(new Set(['a', 'b']), new Set(['b', 'c'])), [['a', false], ['c', true]]);
  assert.deepEqual(selectionChanges(new Set(['a']), new Set(['a'])), []);
});

test('with nothing to choose, the empty text shows', () => {
  const html = render([], []);
  assert.match(html, /No tasks or events yet/);
  assert.doesNotMatch(html, /role="option"/);
});
