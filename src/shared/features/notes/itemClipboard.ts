// This tab's cut or copied items, kept in memory. Cut items stay where they are until pasted, and can be pasted once.
import type { ItemRef } from './folderContents';

export type ClipboardItems = { mode: 'cut' | 'copy'; items: readonly ItemRef[] };
export interface ItemClipboard {
  get(): ClipboardItems | null;
  set(mode: 'cut' | 'copy', items: readonly ItemRef[]): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export function createItemClipboard(): ItemClipboard {
  const listeners = new Set<() => void>();
  let held: ClipboardItems | null = null;
  const change = (next: ClipboardItems | null) => {
    held = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => held,
    set: (mode, items) => change({ mode, items: [...items] }),
    clear: () => { if (held) change(null); },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const itemClipboard = createItemClipboard();
