// The day calendar weeks start on: Monday, or Sunday when chosen. Remembered on this device.
import { useSyncExternalStore } from 'react';

export type WeekStart = 'mon' | 'sun';

const storageKey = 'moddue-week-start';
const listeners = new Set<() => void>();
// Holds a choice storage refused, so it still applies to this page.
let unsaved: WeekStart | null = null;

export function setWeekStart(value: WeekStart): void {
  try {
    if (value === 'mon') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, value);
    unsaved = null;
  } catch { unsaved = value; }
  listeners.forEach(listener => listener());
}

export function useWeekStart(): WeekStart {
  return useSyncExternalStore(subscribe, currentWeekStart, currentWeekStart);
}

function currentWeekStart(): WeekStart {
  if (unsaved) return unsaved;
  try {
    return localStorage.getItem(storageKey) === 'sun' ? 'sun' : 'mon';
  } catch {
    return 'mon';
  }
}

function subscribe(listener: () => void): () => void {
  const storage = (event: StorageEvent) => { if (event.key === storageKey) listener(); };
  listeners.add(listener);
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}
