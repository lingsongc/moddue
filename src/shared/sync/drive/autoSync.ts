// Automatic sync: runs Sync now when asked or shortly after local saves settle, one run at a time, with requests during a run folded into one follow-up.
import type { SyncNow } from './syncNow';

export interface AutoSync {
  request(): void;
  requestAfterSave(): void;
  stop(): void;
}

interface AutoSyncOptions {
  sync: Pick<SyncNow, 'getState' | 'sync'>;
  canSync: () => boolean;
  saveDelay?: number;
}

const defaultSaveDelay = 1_000;
// A run that leaves more to sync is followed by another, up to this many in a row.
const maxFollowUps = 5;

export function createAutoSync({ sync, canSync, saveDelay = defaultSaveDelay }: AutoSyncOptions): AutoSync {
  let running = false;
  let wanted = false;
  let followUps = 0;
  let stopped = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  async function drain() {
    running = true;
    try {
      while (wanted && !stopped && canSync()) {
        wanted = false;
        // Joining a run someone else started may miss changes saved after it began.
        const joined = sync.getState().status === 'running';
        await sync.sync().catch(() => {});
        const state = sync.getState();
        if (joined) wanted = true;
        else if (state.status === 'done' && state.more && followUps < maxFollowUps) {
          followUps += 1;
          wanted = true;
        }
      }
    } finally {
      running = false;
      wanted = false;
    }
  }

  function request() {
    if (stopped || !canSync()) return;
    wanted = true;
    followUps = 0;
    if (!running) void drain();
  }

  return {
    request,
    requestAfterSave() {
      if (stopped) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(request, saveDelay);
    },
    stop() {
      stopped = true;
      clearTimeout(saveTimer);
    },
  };
}
