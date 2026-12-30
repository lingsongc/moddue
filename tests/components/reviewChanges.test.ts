import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { EditableTask } from '../../src/shared/features/tasks/data-access/taskRepository';

const item: EditableTask = { createdAt: 1, deleted: false, context: new Uint8Array(), conflicts: { title: ['Laptop', 'Phone'] }, versions: [
  { fields: { title: 'Laptop' }, changedAt: 1_797_000_000, isThisDevice: true }, { fields: { title: 'Phone' }, changedAt: 1_797_000_000, isThisDevice: false }], record: {
  schemaVersion: 1, appDataId: 'data', id: 'a', title: 'Phone', moduleId: null, category: 'quiz', status: 'pending', deadline: null } };
Object.assign(globalThis, { reviewedItem: item });
const presses = new Map<string, () => void>();
Object.assign(globalThis, { reviewPresses: presses });
const hook = registerHooks({ load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
  if (url.endsWith('/LinkedFiles.tsx')) return { format: 'module', shortCircuit: true, source: 'export function LinkedFiles() { return null; }' };
  if (url.endsWith('/Button.tsx')) return { format: 'module', shortCircuit: true, source: `import { createElement } from 'react';
    export function Button(props) { globalThis.reviewPresses.set(props.children ?? props['aria-label'], props.onPress);
      return createElement('button', { disabled: props.isDisabled, 'aria-label': props['aria-label'] }, props.children); }` };
  if (url.endsWith('/useTaskList.ts')) return { format: 'module', shortCircuit: true,
    source: `const read = () => ({ query: { status: 'loaded', value: globalThis.reviewedItem }, retry() {} });
      export { read as useEntryDetails, read as useTaskDetails, read as useEventDetails };` };
  if (url.endsWith('/DialogOrSheet.tsx')) return { format: 'module', shortCircuit: true,
    source: `import { createElement } from 'react'; export function DialogOrSheet({ title, children, footer }) {
      return createElement('section', { 'aria-label': title }, children, footer); }` };
  return nextLoad(url, context);
} });
const { ReviewChanges } = await import('../../src/shared/features/entries/components/ReviewChanges');
const { TaskDetails } = await import('../../src/shared/features/tasks/components/TaskDetails');
const { TaskRow } = await import('../../src/shared/features/tasks/components/TaskRow/TaskRow');
const { entryMenu } = await import('../../src/shared/features/entries/conflicts');
hook.deregister();

const review = (resolve: (fields: Record<string, unknown>) => void = () => {}) => renderToStaticMarkup(createElement(ReviewChanges, {
  entry: { kind: 'task', item }, modules: [], now: new Date(), presentation: 'dialog',
  actions: { busy: false, failure: null, resolve: async fields => resolve(fields), cancelReview() {} } }));

test('a row says in its menu name when its task has conflicting changes', () => {
  const row = (hasConflicts: boolean) => renderToStaticMarkup(createElement(TaskRow, { title: 'Essay', moduleLabel: 'General', moduleColour: null,
    typeLabel: 'Quiz', status: 'pending', deadline: null, now: new Date(), hasConflicts, onAction() {} }));
  assert.match(row(true), /aria-label="Actions for Essay, has conflicting changes"/);
  assert.match(row(false), /aria-label="Actions for Essay"/);
});

test('Review leads the menu only while there is a conflict', () => {
  const items = [{ id: 'edit', label: 'Edit' }];
  assert.deepEqual(entryMenu('Essay', items, true).items.map(entry => entry.label), ['Review', 'Edit']);
  assert.deepEqual(entryMenu('Essay', items).items.map(entry => entry.label), ['Edit']);
});

test('details offer the review of a conflicting task', () => {
  const asked: unknown[] = [];
  const html = renderToStaticMarkup(createElement(TaskDetails, { taskId: 'a', modules: [], presentation: 'dialog', busy: false, failure: null,
    onClose() {}, onAction: (_, action) => asked.push(action) }));
  assert.match(html, /Changed on two devices\./);
  presses.get('Review')!();
  assert.deepEqual(asked, ['review']);
});

test('the review starts on the shown version, and confirming it saves it again', () => {
  const saved: unknown[] = [];
  const html = review(fields => saved.push(fields));
  const radios = html.match(/<input\b[^>]*type="radio"[^>]*>/g) ?? [];
  assert.equal(radios.length, 2);
  assert.match(radios[0], /checked=""/);
  assert.match(html.replace(/<[^>]*>/g, ' '), /Another device +Current .*Phone .*This device .*Laptop/);
  presses.get('Confirm')!();
  assert.deepEqual(saved, [{ title: 'Phone' }]);
});

test('a task deleted during its review says so and cannot be saved', () => {
  Object.assign(globalThis, { reviewedItem: { ...item, deleted: true } });
  const html = review();
  Object.assign(globalThis, { reviewedItem: item });
  assert.match(html, /This task was deleted\./);
  assert.doesNotMatch(html, /type="radio"/);
  assert.match(html, /<button disabled="">Confirm/);
});
