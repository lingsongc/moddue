// Light or dark appearance: follows the system until the user picks one, which this device remembers and applies
// as `data-theme` on the document.
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const storageKey = 'moddue-theme';
const systemDark = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();

export function applyStoredTheme(): void {
  const stored = storedTheme();
  if (stored) document.documentElement.dataset.theme = stored;
  else delete document.documentElement.dataset.theme;
}

export function setTheme(theme: Theme): void {
  try { localStorage.setItem(storageKey, theme); } catch { /* storage refused: the choice applies to this page only */ }
  document.documentElement.dataset.theme = theme;
  listeners.forEach(listener => listener());
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}

function currentTheme(): Theme {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return matchMedia(systemDark).matches ? 'dark' : 'light';
}

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function subscribe(listener: () => void): () => void {
  const media = matchMedia(systemDark);
  const storage = (event: StorageEvent) => { if (event.key === storageKey) { applyStoredTheme(); listener(); } };
  listeners.add(listener);
  media.addEventListener('change', listener);
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    media.removeEventListener('change', listener);
    window.removeEventListener('storage', storage);
  };
}
