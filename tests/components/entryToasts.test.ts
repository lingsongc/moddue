import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import type { EntryKind } from '../../src/shared/features/entries/taskActions';

const cssHook = registerHooks({ load(url, context, nextLoad) {
  return url.endsWith('.css') ? { format: 'module', source: 'export default {}', shortCircuit: true } : nextLoad(url, context);
} });
const { announceRecoveredSaves, showDeletedToast, showSavedToast } = await import('../../src/shared/features/entries/entryToasts');
const { toastQueues } = await import('../../src/shared/components/Toast/toastQueue');
cssHook.deregister();

const toasts = () => toastQueues['bottom-right'].visibleToasts.map(toast => toast.content);
const messages = () => toasts().map(toast => toast.message);
const settled = () => new Promise(resolve => setImmediate(resolve));
afterEach(() => { toastQueues['bottom-right'].clear(); });

function repositories(pending: Partial<Record<EntryKind, string[]>>) {
  const confirmed: string[] = [];
  const repository = (kind: EntryKind) => ({
    unconfirmedSaves: async () => (pending[kind] ?? []).map(requestId => ({ requestId })),
    confirmSave: async (requestId: string) => { confirmed.push(requestId); },
  });
  return { confirmed, load: async () => ({ task: repository('task'), event: repository('event') }) };
}

test('a save is announced by its kind', () => {
  showSavedToast('event');
  showSavedToast('task');
  assert.deepEqual(messages(), ['Task saved on this device.', 'Event saved on this device.']);
});

test('recovered saves of both kinds are announced once and then confirmed', async () => {
  const { load, confirmed } = repositories({ task: ['create:t'], event: ['create:e'] });
  await announceRecoveredSaves(load, () => true);
  assert.deepEqual(messages(), ['Previous saves were recovered on this device.']);
  assert.deepEqual(confirmed, ['create:t', 'create:e']);
});

test('nothing is announced or confirmed without recovered saves, or once the view has gone', async () => {
  await announceRecoveredSaves(repositories({}).load, () => true);
  const gone = repositories({ task: ['create:t'] });
  await announceRecoveredSaves(gone.load, () => false);
  assert.deepEqual(messages(), []);
  assert.deepEqual(gone.confirmed, []);
});

test('a failed check of earlier saves says so', async () => {
  await announceRecoveredSaves(() => Promise.reject(new Error('closed')), () => true);
  assert.deepEqual(messages(), ['Couldn’t check previous saves on this device. Try reopening the app.']);
});

test('a deletion offers Restore, and a failed restore offers Retry until it works', async () => {
  const results = [false, true];
  const restored: string[] = [];
  showDeletedToast({ restore: async entry => { restored.push(entry.id); return results.shift()!; } }, { kind: 'event', id: 'e' });
  const [deleted] = toasts();
  assert.equal(deleted.message, 'Event moved to bin.');
  assert.equal(deleted.action?.label, 'Restore');
  toastQueues['bottom-right'].clear();
  deleted.action!.onPress();
  await settled();
  const [failed] = toasts();
  assert.equal(failed.message, 'Couldn’t restore this item.');
  assert.equal(failed.action?.label, 'Retry');
  toastQueues['bottom-right'].clear();
  failed.action!.onPress();
  await settled();
  assert.deepEqual(restored, ['e', 'e']);
  assert.deepEqual(messages(), []);
});
