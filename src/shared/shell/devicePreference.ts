// A choice between two or more values, remembered on this device and shared with the app's other tabs. The first value
// is the default and is the one not stored.
import { useSyncExternalStore } from 'react';

export function devicePreference<T extends string>(storageKey: string, values: readonly [T, ...T[]]): { set(value: T): void; use(): T } {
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
  };
}
