import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registerHooks } from 'node:module';
import { CalendarDate } from '@internationalized/date';
import { I18nProvider } from 'react-aria-components';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module', shortCircuit: true,
    source: `export function useTaskDetails() { return { query: { status: 'loaded', value: { deleted: false, record: {
      id: 'task', title: 'Read chapter', category: 'assignment', moduleId: null, status: 'pending', deadline: null, description: 'Bring <b>notes</b>'
    } } }, retry() {} }; }` };
  if (url.endsWith('/LinkedFiles.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function LinkedFiles({ source }) { return createElement('section', { 'aria-label': 'Files of ' + source.type + ' ' + source.id }); }` };
  if (url.endsWith('/DialogOrSheet.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function DialogOrSheet({children, footer}) {
      return createElement('section', null, children, footer); }` };
  return nextLoad(url, context);
} });
const { TaskRow } = await import('../../src/shared/features/tasks/components/TaskRow/TaskRow');
const { DeadlineBadge } = await import('../../src/shared/features/tasks/components/DeadlineBadge');
const { TaskActionMenu, TaskStatusChips } = await import('../../src/shared/features/tasks/components/TaskActionMenu');
const { TaskFormActions } = await import('../../src/shared/features/tasks/components/TaskFormActions');
const { EntryForm } = await import('../../src/shared/features/entries/components/EntryForm');
const { TaskDetails } = await import('../../src/shared/features/tasks/components/TaskDetails');
cssHook.deregister();

test('undated task rows expose their saved status without needing a deadline', () => {
  for (const status of ['pending', 'ongoing', 'done'] as const) {
    const html = renderToStaticMarkup(createElement(TaskRow, { title: 'Read', moduleLabel: 'General', moduleColour: null,
      typeLabel: 'Assignment', status, deadline: null, now: new Date(), onOpen() {}, onAction() {} }));
    const words = html.replace(/<[^>]*>/g, ' ');
    assert.match(words, new RegExp(status[0].toUpperCase() + status.slice(1)));
    assert.match(words, /No deadline/);
  }
});

test('a task details trigger describes its module, deadline and saved status', () => {
  const html = renderToStaticMarkup(createElement(TaskRow, { title: 'Read', moduleLabel: 'General', moduleColour: null,
    typeLabel: 'Assignment', status: 'ongoing', deadline: null, now: new Date(), onOpen() {}, onAction() {} }));
  const trigger = html.match(/<button[^>]*aria-label="Open Read"[^>]*>/)?.[0] ?? '';
  const ids = trigger.match(/aria-describedby="([^"]+)"/)?.[1].split(' ') ?? [];
  assert.equal(ids.length, 3);
  const descriptions = ids.map(id => html.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? '').join(' ');
  assert.match(descriptions, /General/);
  assert.match(descriptions, /No deadline/);
  assert.match(descriptions, /Ongoing/);
});

test('task details offers Close to dismiss alongside Edit and Delete', () => {
  const html = renderToStaticMarkup(createElement(TaskDetails, { taskId: 'task', modules: [], presentation: 'dialog',
    busy: false, failure: null, onClose() {}, onAction() {} }));
  assert.match(html, /<button\b[^>]*>[\s\S]*?>Close<\/span>/);
  assert.match(html, />Edit<\/span>/);
  assert.match(html, />Delete<\/span>/);
  assert.doesNotMatch(html, />Cancel</);
});

test('task details show the description as plain text', () => {
  const html = renderToStaticMarkup(createElement(TaskDetails, { taskId: 'task', modules: [], presentation: 'dialog',
    busy: false, failure: null, onClose() {}, onAction() {} }));
  assert.match(html, /<dt>Description<\/dt>/);
  assert.match(html, /Bring &lt;b&gt;notes&lt;\/b&gt;/);
});

test('a task row exposes separate keyboard controls to open details and its action menu', () => {
  const html = renderToStaticMarkup(createElement(TaskRow, { title: 'Read <script> safely', moduleLabel: 'General', moduleColour: null,
    typeLabel: 'Admin', status: 'pending', deadline: null, now: new Date(), onOpen() {}, onAction() {} }));
  assert.match(html, /aria-label="Open Read &lt;script&gt; safely"/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /aria-label="Actions for Read &lt;script&gt; safely"/);
  assert.equal((html.match(/<button\b/g) ?? []).length, 2);
  assert.doesNotMatch(html, /<script>/);
});

test('a deadline badge says its urgency in words and shows nothing without a deadline', () => {
  const now = new Date('2026-12-07T04:00:00Z');
  const overdue = createDeadline('2026-12-01', '23:59', 'UTC');
  assert.match(renderToStaticMarkup(createElement(DeadlineBadge, { deadline: overdue, status: 'pending', now })), /Overdue: /);
  assert.equal(renderToStaticMarkup(createElement(DeadlineBadge, { deadline: null, status: 'pending', now })), '');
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

test('a calendar date prefills the task date without changing the default deadline time', () => {
  const html = renderToStaticMarkup(createElement(I18nProvider, { locale: 'en-GB',
    children: createElement(EntryForm, { kind: 'task', initialDate: new CalendarDate(2026, 12, 8), onSaved() {} }) }));
  const segments = html.match(/<[^>]+role="spinbutton"[^>]*>/g) ?? [];
  assert.ok(segments.some(segment => /aria-label="day, /.test(segment) && /aria-valuenow="8"/.test(segment)));
  assert.ok(segments.some(segment => /aria-label="month, /.test(segment) && /aria-valuenow="12"/.test(segment)));
  assert.ok(segments.some(segment => /aria-label="year, /.test(segment) && /aria-valuenow="2026"/.test(segment)));
  assert.ok(segments.some(segment => /aria-label="hour, /.test(segment) && /aria-valuenow="23"/.test(segment)));
  assert.ok(segments.some(segment => /aria-label="minute, /.test(segment) && /aria-valuenow="59"/.test(segment)));
});

test('task details show the task’s Files section after the description', () => {
  const html = renderToStaticMarkup(createElement(TaskDetails, { taskId: 'task', modules: [], presentation: 'dialog',
    busy: false, failure: null, onClose() {}, onAction() {} }));
  assert.match(html, /<dt>Description<\/dt>[\s\S]*aria-label="Files of task task"/);
});
