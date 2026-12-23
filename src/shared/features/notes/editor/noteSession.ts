// One open note: its live Yjs document, saved shortly after each edit and kept up to date with what other tabs and sync save.
// A note holding content from a newer version of Moddue is never written: showing it would remove what this version lacks.
import * as Y from 'yjs';
import type { NoteTextStore, SavedText } from '../../../sync/notes/noteTextStore';
import { noteContentVersion } from './noteExtensions';

export type SessionState = { save: 'saved' | 'saving' | 'failed'; readOnly: boolean };
export interface NoteSession {
  doc: Y.Doc;
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  retry(): Promise<void>;
  /** Saves what is waiting to be saved, whatever the delay. */
  flush(): Promise<void>;
  /** Saves, lets the text upload and releases the document; rejects when the last edits couldn't be saved. */
  close(): Promise<void>;
}
type SessionOptions = {
  store: NoteTextStore;
  onTextChange(listener: (noteId: string) => void): () => void;
  /** Tells other tabs and sync that the note's text was saved. */
  announce(noteId: string): void;
  saveDelay?: number;
};

const closeAttempts = 3;
// Marks text that was already saved, so it isn't saved again.
const remote = Symbol('saved text');

export async function openNoteSession(noteId: string, { store, onTextChange, announce, saveDelay = 300 }: SessionOptions): Promise<NoteSession> {
  const doc = new Y.Doc();
  const listeners = new Set<() => void>();
  let state: SessionState = { save: 'saved', readOnly: false };
  let waiting: Uint8Array[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> = Promise.resolve();
  let reading: Promise<void> = Promise.resolve();
  let seq = 0;
  let closed = false;

  const setState = (change: Partial<SessionState>) => {
    const next = { ...state, ...change };
    if (next.save === state.save && next.readOnly === state.readOnly) return;
    state = next;
    for (const listener of listeners) listener();
  };
  // Newer content goes into a document that is only ever shown, never one that is being edited.
  const receive = (saved: SavedText, opening = false) => {
    if (saved.contentVersion > noteContentVersion) {
      setState({ readOnly: true });
      if (!opening) return;
    }
    seq = saved.seq;
    if (saved.update) Y.applyUpdateV2(doc, saved.update, remote);
  };
  const catchUp = () => {
    reading = reading.then(async () => {
      if (closed || state.readOnly) return;
      const saved = await store.since(noteId, seq);
      if (!closed) receive(saved);
    }).catch(() => { /* The next change, or opening the note again, reads it. */ });
    return reading;
  };

  // One save at a time; edits made meanwhile go with the next.
  const save = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    saving = saving.catch(() => {}).then(async () => {
      if (waiting.length === 0) return;
      const taken = waiting;
      waiting = [];
      setState({ save: 'saving' });
      try {
        await store.append(noteId, taken.length === 1 ? taken[0] : Y.mergeUpdatesV2(taken), noteContentVersion);
      } catch (error) {
        waiting = [...taken, ...waiting];
        setState({ save: 'failed' });
        throw error;
      }
      if (waiting.length === 0) setState({ save: 'saved' });
      announce(noteId);
    });
    return saving;
  };
  doc.on('updateV2', (update: Uint8Array, origin: unknown) => {
    if (origin === remote || state.readOnly || closed) return;
    waiting.push(update);
    setState({ save: 'saving' });
    clearTimeout(timer);
    timer = setTimeout(() => { save().catch(() => {}); }, saveDelay);
  });

  // Heard from before the first read, so a save in between isn't missed.
  const unsubscribe = onTextChange(changedId => { if (changedId === noteId) void catchUp(); });
  try {
    reading = store.load(noteId).then(saved => receive(saved, true));
    await reading;
  } catch (error) {
    unsubscribe();
    doc.destroy();
    throw error;
  }

  return {
    doc,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retry: save,
    flush: save,
    async close() {
      if (closed) return;
      closed = true;
      unsubscribe();
      try {
        for (let attempt = 1; ; attempt++) {
          try {
            await save();
            break;
          } catch (error) {
            if (attempt === closeAttempts) throw error;
            await new Promise(resolve => setTimeout(resolve, saveDelay * attempt));
          }
        }
        await store.release(noteId);
      } finally {
        doc.destroy();
      }
    },
  };
}
