// Task and event save confirmations, shown as toasts: new saves, and receipts of earlier saves recovered on start. A
// receipt is acknowledged only once its toast is queued; one that can't be acknowledged stays for the next start.
import { useEffect } from 'react';
import { showToast } from '../../components/Toast/toastQueue';
import type { SavedEntry } from './taskActions';

export function useTaskSaveNotices() {
  useEffect(() => {
    let active = true;
    void loadRepositories().then(async repositories => {
      const pending = (await Promise.all((['task', 'event'] as const).map(async kind =>
        (await repositories[kind].unconfirmedSaves()).map(({ requestId }) => ({ kind, requestId }))))).flat();
      if (!active || !pending.length) return;
      showToast({ message: 'Previous saves were recovered on this device.', tone: 'success' });
      await Promise.all(pending.map(({ kind, requestId }) => repositories[kind].confirmSave(requestId))).catch(() => {});
    }).catch(() => {
      if (active) showToast({ message: 'Couldn’t check previous saves on this device. Try reopening the app.', tone: 'error' }, { duration: null });
    });
    return () => { active = false; };
  }, []);

  const entrySaved = ({ kind, record }: SavedEntry) => {
    showToast({ message: `${kind === 'task' ? 'Task' : 'Event'} saved on this device.`, tone: 'success' });
    void loadRepositories().then(repositories => repositories[kind].confirmSave(`create:${record.id}`)).catch(() => {});
  };
  return { entrySaved };
}

async function loadRepositories() {
  const [{ taskRepository }, { eventRepository }] = await Promise.all([import('./data-access/taskStore'), import('../events/data-access/eventStore')]);
  return { task: taskRepository, event: eventRepository };
}
