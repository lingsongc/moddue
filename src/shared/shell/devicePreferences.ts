// Choices remembered on this device and shared with the app's other tabs: the day calendar weeks start on, Monday or
// Sunday; whether tasks have an Ongoing status, where off shows ongoing tasks as Pending and keeps their stored status;
// whether file transfers wait for Wi‑Fi; and the Notes folder and file display choices.
import { useSyncExternalStore } from 'react';

export type WeekStart = 'mon' | 'sun';
export type NotesDisplayMode = 'grid' | 'list';

const weekStart = devicePreference<WeekStart>('moddue-week-start', ['mon', 'sun']);
const ongoingStatus = devicePreference<'on' | 'off'>('moddue-ongoing-status', ['on', 'off']);
const fileTransfers = devicePreference<'wifi' | 'any'>('moddue-file-transfers', ['wifi', 'any']);
const notesFolderView = devicePreference<NotesDisplayMode>('moddue-notes-folder-view', ['grid', 'list']);
const notesFileView = devicePreference<NotesDisplayMode>('moddue-notes-file-view', ['list', 'grid']);

export const setWeekStart = weekStart.set;
export const useWeekStart = weekStart.use;
export const setOngoingStatus = (isOn: boolean) => ongoingStatus.set(isOn ? 'on' : 'off');
export const useOngoingStatus = () => ongoingStatus.use() === 'on';
export const setTransferPreference = fileTransfers.set;
export const useTransferPreference = fileTransfers.use;
export const transferPreference = fileTransfers.get;
export const subscribeTransferPreference = fileTransfers.subscribe;
export const useNotesFolderView = notesFolderView.use;
export const setNotesFolderView = notesFolderView.set;
export const useNotesFileView = notesFileView.use;
export const setNotesFileView = notesFileView.set;

// A choice between two or more values. The first value is the default and is the one not stored.
export function devicePreference<T extends string>(storageKey: string, values: readonly [T, ...T[]]): {
  set(value: T): void; use(): T; get(): T; subscribe(listener: () => void): () => void;
} {
  const fallback = values[0];
  const listeners = new Set<() => void>();
  // Holds a choice storage refused, so it still applies to this page.
  let unsaved: T | null = null;

  const current = (): T => {
    if (unsaved) return unsaved;
    try {
      const stored = localStorage.getItem(storageKey);
      return values.find(value => value === stored) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const subscribe = (listener: () => void) => {
    const storage = (event: StorageEvent) => { if (event.key === storageKey) listener(); };
    listeners.add(listener);
    window.addEventListener('storage', storage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', storage);
    };
  };

  return {
    set(value) {
      try {
        if (value === fallback) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, value);
        unsaved = null;
      } catch { unsaved = value; }
      listeners.forEach(listener => listener());
    },
    use: () => useSyncExternalStore(subscribe, current, current),
    get: current,
    subscribe,
  };
}
