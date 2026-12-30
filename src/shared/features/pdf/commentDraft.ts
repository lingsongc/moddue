// The text of a comment open for editing: saved after a pause and on demand, and kept so it can be copied if the comment is
// deleted elsewhere meanwhile.

/** How long typing pauses before it is saved. */
const pause = 1000;

export type CommentDraftState = { text: string; isDeleted: boolean };
export interface CommentDraft {
  state(): CommentDraftState;
  subscribe(listener: () => void): () => void;
  change(text: string): void;
  /** Whether there is text that hasn't been handed over to be saved. */
  isUnsaved(): boolean;
  /** Hands over the text now. */
  flush(): Promise<void>;
  /** The comment was deleted somewhere else. */
  setDeleted(): void;
  /** Hands over what is left, or removes the comment when it has no text. */
  close(): Promise<void>;
}

export function openCommentDraft(text: string, comment: { save(text: string): Promise<void>; remove(): Promise<void> }): CommentDraft {
  const listeners = new Set<() => void>();
  let state: CommentDraftState = { text, isDeleted: false };
  let saved = text;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const publish = (next: CommentDraftState) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  // An empty comment isn't stored, so clearing the text saves nothing until the editor closes.
  const isUnsaved = () => !state.isDeleted && state.text !== saved && state.text.trim() !== '';
  const flush = async () => {
    clearTimeout(timer);
    if (!isUnsaved()) return;
    const before = saved;
    saved = state.text;
    try {
      await comment.save(saved);
    } catch (error) {
      saved = before;
      throw error;
    }
  };
  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    change(next) {
      if (state.isDeleted) return;
      publish({ ...state, text: next });
      clearTimeout(timer);
      timer = setTimeout(() => { flush().catch(() => {}); }, pause);
    },
    isUnsaved,
    flush,
    setDeleted() {
      clearTimeout(timer);
      if (!state.isDeleted) publish({ ...state, isDeleted: true });
    },
    async close() {
      if (state.isDeleted) return;
      if (state.text.trim()) await flush();
      else {
        clearTimeout(timer);
        await comment.remove();
      }
    },
  };
}
