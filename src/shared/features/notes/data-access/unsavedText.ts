// Holds a note's last edits while the page closes, because the database can't finish saving in time. They are saved when the
// app next starts or the note is next opened. Saving the same edits twice changes nothing, so a copy left behind does no harm.
import * as Y from 'yjs';
import type { NoteTextStore } from '../../../sync/notes/noteTextStore';
import { decodeBytes, encodeBytes } from '../../../sync/encoding';

const prefix = 'moddue:unsaved-note-text:';
type TextStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

/** Keeps the edits until forget is called; nothing is kept when storage is full or blocked. */
export function keepUnsaved(noteId: string, updates: readonly Uint8Array[], contentVersion: number, storage: TextStorage = localStorage): { forget(): void } {
  const key = `${prefix}${crypto.randomUUID()}`;
  if (updates.length) {
    try { storage.setItem(key, JSON.stringify({ noteId, contentVersion, update: encodeBytes(Y.mergeUpdatesV2([...updates])) })); } catch { /* The ordinary save may still finish. */ }
  }
  return { forget: () => { try { storage.removeItem(key); } catch { /* Nothing was kept. */ } } };
}

/** Saves what was kept, returning the notes it belongs to. Edits that can't be saved now stay for next time. */
export async function recoverUnsaved(store: Pick<NoteTextStore, 'append'>, storage: TextStorage = localStorage): Promise<string[]> {
  const recovered: string[] = [];
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(key => key?.startsWith(prefix));
  for (const key of keys) {
    const kept = read(storage.getItem(key!));
    if (kept) {
      await store.append(kept.noteId, kept.update, kept.contentVersion);
      recovered.push(kept.noteId);
    }
    storage.removeItem(key!);
  }
  return recovered;
}

function read(value: string | null): { noteId: string; contentVersion: number; update: Uint8Array } | null {
  try {
    const { noteId, contentVersion, update } = JSON.parse(value ?? '') as Record<string, unknown>;
    if (typeof noteId !== 'string' || typeof update !== 'string' || !Number.isSafeInteger(contentVersion)) return null;
    const bytes = decodeBytes(update);
    const doc = new Y.Doc();
    Y.applyUpdateV2(doc, bytes);
    doc.destroy();
    return { noteId, contentVersion: Number(contentVersion), update: bytes };
  } catch {
    return null;
  }
}
