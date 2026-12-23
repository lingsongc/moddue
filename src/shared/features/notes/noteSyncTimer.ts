// Asks for a sync once typing has stopped for a while, or has gone on long enough. It counts from when edits were saved, as
// the upload rules do, so the text is due by the time it asks.
export interface NoteSyncTimer { edited(): void; stop(): void }

export function createNoteSyncTimer({ request, now = Date.now, idleMs, maxWaitMs }: {
  request: () => void; now?: () => number; idleMs: number; maxWaitMs: number;
}): NoteSyncTimer {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let since: number | null = null;

  function wait() {
    clearTimeout(timer);
    timer = setTimeout(fire, Math.max(0, dueAt() - now()));
  }
  const dueAt = () => Math.min(last + idleMs, since! + maxWaitMs);
  // Browsers may run a timer slightly early, when the text isn't due yet.
  function fire() {
    if (now() < dueAt()) { wait(); return; }
    // Text may have started waiting later than counted here, when something else uploaded meanwhile, so typing that hasn't
    // stopped is followed until it does.
    const typing = now() < last + idleMs;
    since = typing ? now() : null;
    request();
    if (typing) wait();
  }

  return {
    edited() {
      last = now();
      since ??= last;
      wait();
    },
    stop() { clearTimeout(timer); since = null; },
  };
}
