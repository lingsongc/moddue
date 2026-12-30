// The one copy between Moddue and My Drive that may run at a time, a save or an add: how far it has got, Cancel, and
// whether another is still running. It is held from the press to the result, the picker and questions included, and lives
// outside the pages, so it carries on while the user moves around the app.
export type DriveJobKind = 'save' | 'add';
/** current is the file being copied, counted from 1; both are 0 before the files are known. */
export type DriveJobProgress = { kind: DriveJobKind; current: number; total: number };
export type DriveJobRun = {
  step(kind: DriveJobKind, current: number, total: number): void;
  cancelled(): boolean;
  /** Ends requests as soon as the user cancels. */
  signal: AbortSignal;
  /** Waits for something that can't be ended itself, giving up with a CancelledError on Cancel. */
  orCancel<T>(waiting: Promise<T>): Promise<T>;
};

export class CancelledError extends Error {}

export interface DriveJob {
  /** Calls work at once, or returns null without calling it while another job is held. */
  start<T>(work: (run: DriveJobRun) => Promise<T>): Promise<T | null>;
  /** Takes the progress away at once; the job is held until its work has ended. */
  cancel(): void;
  busy(): boolean;
  progress(): DriveJobProgress | null;
  subscribe(listener: () => void): () => void;
}

export function createDriveJob(): DriveJob {
  const listeners = new Set<() => void>();
  let progress: DriveJobProgress | null = null;
  let held: AbortController | null = null;
  const set = (next: DriveJobProgress | null) => {
    progress = next;
    for (const listener of listeners) listener();
  };
  return {
    async start(work) {
      if (held) return null;
      const { signal } = held = new AbortController();
      set(null);
      try {
        return await work({
          step(kind, current, total) { if (!signal.aborted) set({ kind, current, total }); },
          cancelled: () => signal.aborted,
          signal,
          orCancel: waiting => new Promise((resolve, reject) => {
            const giveUp = () => reject(new CancelledError());
            if (signal.aborted) giveUp();
            signal.addEventListener('abort', giveUp, { once: true });
            waiting.then(resolve, reject).finally(() => signal.removeEventListener('abort', giveUp));
          }),
        });
      } finally {
        held = null;
        set(null);
      }
    },
    cancel() {
      held?.abort();
      set(null);
    },
    busy: () => held !== null,
    progress: () => progress,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
