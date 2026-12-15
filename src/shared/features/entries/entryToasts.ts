// The toasts for tasks and events: saved, recovered from an earlier session, and moved to the bin with Restore.
import { showToast } from '../../components/Toast/toastQueue';
import type { EntryKind, EntryRef, TaskActions } from './taskActions';

type SaveReceipts = Record<EntryKind, {
  unconfirmedSaves(): Promise<readonly { requestId: string }[]>;
  confirmSave(requestId: string): Promise<void>;
}>;

const kindNames: Record<EntryKind, string> = { task: 'Task', event: 'Event' };

export function showSavedToast(kind: EntryKind): void {
  showToast({ message: `${kindNames[kind]} saved on this device.`, tone: 'success' });
}

/** A receipt is acknowledged only once its toast is queued; one that can't be acknowledged stays for the next start. */
export async function announceRecoveredSaves(load: () => Promise<SaveReceipts>, isActive: () => boolean): Promise<void> {
  try {
    const repositories = await load();
    const pending = (await Promise.all((['task', 'event'] as const).map(async kind =>
      (await repositories[kind].unconfirmedSaves()).map(({ requestId }) => ({ kind, requestId }))))).flat();
    if (!isActive() || !pending.length) return;
    showToast({ message: 'Previous saves were recovered on this device.', tone: 'success' });
    await Promise.all(pending.map(({ kind, requestId }) => repositories[kind].confirmSave(requestId))).catch(() => {});
  } catch {
    if (isActive()) showToast({ message: 'Couldn’t check previous saves on this device. Try reopening the app.', tone: 'error' }, { duration: null });
  }
}

export function showDeletedToast(actions: Pick<TaskActions, 'restore'>, entry: EntryRef): void {
  showToast({ message: `${kindNames[entry.kind]} moved to bin.`, action: { label: 'Restore', onPress: () => { void restoreOrRetry(actions, entry); } } });
}

async function restoreOrRetry(actions: Pick<TaskActions, 'restore'>, entry: EntryRef): Promise<void> {
  if (await actions.restore(entry)) return;
  showToast({ message: 'Couldn’t restore this item.', tone: 'error', action: { label: 'Retry', onPress: () => { void restoreOrRetry(actions, entry); } } });
}
