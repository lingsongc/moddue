// Sync status for the indicator: combines the account connection, the Sync now state and the count of records waiting to upload.
import type { AccountConnection, AccountState } from '../../sync/google/accountConnection';
import type { SyncNow, SyncState } from '../../sync/drive/syncNow';

export type SyncStatus =
  | { kind: 'loading' }
  | { kind: 'local' }
  | { kind: 'syncing' }
  | { kind: 'synced' }
  | { kind: 'unsynced'; reason: 'pending' | 'failed' | 'reconnect' };

export interface SyncStatusStore {
  getState(): SyncStatus;
  subscribe(listener: () => void): () => void;
}

interface SyncStatusOptions {
  account: Pick<AccountConnection, 'getState' | 'subscribe'>;
  sync: Pick<SyncNow, 'getState' | 'subscribe'>;
  pendingUploads: () => Promise<number>;
  subscribeChanges: (listener: () => void) => () => void;
}

export function createSyncStatus({ account, sync, pendingUploads, subscribeChanges }: SyncStatusOptions): SyncStatusStore {
  const listeners = new Set<() => void>();
  // Unknown until the first count, and after a count fails; both read as not yet synced.
  let pending: number | null = null;
  let status: SyncStatus = deriveSyncStatus(account.getState(), sync.getState(), pending);
  let reads = 0;
  let wasRunning = sync.getState().status === 'running';

  function update() {
    const next = deriveSyncStatus(account.getState(), sync.getState(), pending);
    if (sameStatus(next, status)) return;
    status = next;
    for (const listener of listeners) listener();
  }

  async function recount() {
    const read = ++reads;
    let count: number | null;
    try { count = await pendingUploads(); } catch { count = null; }
    if (read !== reads) return;
    pending = count;
    update();
  }

  account.subscribe(update);
  sync.subscribe(() => {
    const running = sync.getState().status === 'running';
    if (wasRunning && !running) void recount();
    wasRunning = running;
    update();
  });
  subscribeChanges(() => void recount());
  void recount();

  return {
    getState: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

// The sync problem a screen reader has already heard about: announced once, again only after a sync succeeds or the
// account disconnects. `opening` holds back the status found when the app opens.
export type AnnouncedSyncProblem = 'opening' | 'failed' | 'reconnect' | null;

export function syncAnnouncement(announced: AnnouncedSyncProblem, next: SyncStatus): { message: string | null; announced: AnnouncedSyncProblem } {
  if (next.kind === 'loading') return { message: null, announced };
  if (next.kind === 'synced' || next.kind === 'local') return { message: null, announced: null };
  if (next.kind !== 'unsynced' || next.reason === 'pending') return { message: null, announced: announced === 'opening' ? null : announced };
  if (announced === 'opening' || announced === next.reason) return { message: null, announced: next.reason };
  return { message: next.reason === 'failed' ? 'Sync didn’t finish' : 'Reconnect to sync', announced: next.reason };
}

function deriveSyncStatus(account: AccountState, sync: SyncState, pending: number | null): SyncStatus {
  if (account.status === 'loading') return { kind: 'loading' };
  if (account.status === 'disconnected') return { kind: 'local' };
  if (sync.status === 'running') return { kind: 'syncing' };
  if (account.status === 'reconnect') return { kind: 'unsynced', reason: 'reconnect' };
  if (sync.status === 'error') return { kind: 'unsynced', reason: 'failed' };
  if (sync.status === 'merge-offer' || sync.status === 'paused') return { kind: 'unsynced', reason: 'pending' };
  if (pending !== 0 || (sync.status === 'done' && sync.more)) return { kind: 'unsynced', reason: 'pending' };
  return { kind: 'synced' };
}

function sameStatus(a: SyncStatus, b: SyncStatus) {
  return a.kind === b.kind && (a.kind !== 'unsynced' || b.kind !== 'unsynced' || a.reason === b.reason);
}
