// Task and event save confirmations, shown as toasts: new saves, and receipts of earlier saves recovered on start.
import { useEffect } from 'react';
import { announceRecoveredSaves, showSavedToast } from './entryToasts';
import type { SavedEntry } from './taskActions';

export function useTaskSaveNotices() {
  useEffect(() => {
    let active = true;
    void announceRecoveredSaves(loadRepositories, () => active);
    return () => { active = false; };
  }, []);

  const entrySaved = ({ kind, record }: SavedEntry) => {
    showSavedToast(kind);
    void loadRepositories().then(repositories => repositories[kind].confirmSave(`create:${record.id}`)).catch(() => {});
  };
  return { entrySaved };
}

async function loadRepositories() {
  const [{ taskRepository }, { eventRepository }] = await Promise.all([import('../tasks/data-access/taskStore'), import('../events/data-access/eventStore')]);
  return { task: taskRepository, event: eventRepository };
}
