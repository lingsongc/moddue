// Appearance choice: System follows the device's light or dark setting; Light or Dark is remembered on this device and
// applied as `data-theme` on the document.
import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

const storageKey = 'moddue-theme';
const listeners = new Set<() => void>();

export function applyStoredTheme(): void {
  const stored = storedChoice();
  if (stored === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = stored;
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, choice);
  } catch { /* storage refused: the choice applies to this page only */ }
  if (choice === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  listeners.forEach(listener => listener());
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, currentChoice);
}

function currentChoice(): ThemeChoice {
  const forced = document.documentElement.dataset.theme;
  return forced === 'light' || forced === 'dark' ? forced : 'system';
}

function storedChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

function subscribe(listener: () => void): () => void {
  const storage = (event: StorageEvent) => { if (event.key === storageKey) { applyStoredTheme(); listener(); } };
  listeners.add(listener);
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}
