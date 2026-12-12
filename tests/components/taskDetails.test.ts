import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.module.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  return nextLoad(url, context);
} });
const { TaskRow } = await import('../../src/shared/features/tasks/components/TaskRow/TaskRow');
const { TaskActionMenu, TaskStatusChips } = await import('../../src/shared/features/tasks/components/TaskActionMenu');
const { TaskFormActions } = await import('../../src/shared/features/tasks/components/TaskFormActions');
cssHook.deregister();

test('a task row exposes separate keyboard controls to open details and its action menu', () => {
  const html = renderToStaticMarkup(createElement(TaskRow, { title: 'Read <script> safely', moduleLabel: 'General', moduleColour: null,
    typeLabel: 'Admin', status: 'pending', deadline: null, onOpen() {}, onAction() {} }));
  assert.match(html, /aria-label="Open Read &lt;script&gt; safely"/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /aria-label="Actions for Read &lt;script&gt; safely"/);
  assert.equal((html.match(/<button\b/g) ?? []).length, 2);
  assert.doesNotMatch(html, /<script>/);
});

test('task action menus can prevent further actions while a save is pending', () => {
  const html = renderToStaticMarkup(createElement(TaskActionMenu, { title: 'Save me', status: 'pending', isDisabled: true, onAction() {} }));
  assert.match(html, /aria-label="Actions for Save me"/);
  assert.match(html, /\bdisabled=""/);
});

test('task status chips show every status and select only the saved status', () => {
  const html = renderToStaticMarkup(createElement(TaskStatusChips, { status: 'pending', onAction() {} }));
  assert.match(html, /aria-label="Task status"/);
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  assert.equal(buttons.length, 3);
  assert.match(buttons[0], /aria-checked="true"/);
  assert.match(buttons[0], />Pending</);
  assert.match(buttons[1], /aria-checked="false"/);
  assert.match(buttons[1], />Ongoing</);
  assert.match(buttons[2], /aria-checked="false"/);
  assert.match(buttons[2], />Done</);
});

test('task status chips retain their saved selection while a save disables changes', () => {
  const html = renderToStaticMarkup(createElement(TaskStatusChips, { status: 'done', isDisabled: true, onAction() {} }));
  const selected = html.match(/<button\b[^>]*aria-checked="true"[^>]*>[\s\S]*?<\/button>/g) ?? [];
  assert.equal(selected.length, 1);
  assert.match(selected[0], />Done</);
  assert.equal((html.match(/\bdisabled=""/g) ?? []).length, 3);
});

test('dialog task actions submit their associated form and offer cancellation', () => {
  const html = renderToStaticMarkup(createElement(TaskFormActions, { label: 'Save task', formId: 'edit-task', saving: false, onCancel() {} }));
  assert.match(html, /<button\b[^>]*type="submit"[^>]*form="edit-task"/);
  assert.match(html, />Save task</);
  assert.match(html, />Cancel</);
});

test('page task actions submit their containing form without a second cancel control', () => {
  const html = renderToStaticMarkup(createElement(TaskFormActions, { label: 'Add task', saving: false }));
  assert.match(html, /type="submit"/);
  assert.match(html, />Add task</);
  assert.doesNotMatch(html, />Cancel<|form="/);
});

test('task form submit actions keep their label available and prevent duplicate presses during a save', () => {
  const html = renderToStaticMarkup(createElement(TaskFormActions, { label: 'Save task', saving: true }));
  assert.match(html, /aria-disabled="true"/);
  assert.match(html, /<span(?![^>]*aria-hidden="true")[^>]*>Save task<\/span>/);
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
});
