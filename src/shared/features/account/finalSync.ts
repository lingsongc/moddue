// Final sync before disconnecting: runs Sync now, including text still being typed, until it has nothing more to fetch, then says whether everything on this device reached Google.
import type { SyncNow } from '../../sync/drive/syncNow';

export type FinalSyncResult = { ok: true } | { ok: false; pending: number; reason: 'reconnect' | 'failed' };

interface FinalSyncOptions {
  sync: Pick<SyncNow, 'getState' | 'syncAll'>;
  pendingUploads: () => Promise<number>;
  canSync: () => boolean;
}

const maxRuns = 5;

export async function runFinalSync({ sync, pendingUploads, canSync }: FinalSyncOptions): Promise<FinalSyncResult> {
  if (!canSync()) return { ok: false, pending: await countOrZero(pendingUploads), reason: 'reconnect' };
  for (let run = 0; run < maxRuns; run++) {
    await sync.syncAll();
    const state = sync.getState();
    if (state.status !== 'done' || !state.more) break;
  }
  if (!canSync()) return { ok: false, pending: await countOrZero(pendingUploads), reason: 'reconnect' };
  const state = sync.getState();
  let pending: number;
  try { pending = await pendingUploads(); } catch { return { ok: false, pending: 0, reason: 'failed' }; }
  if (state.status === 'done' && !state.more && pending === 0) return { ok: true };
  return { ok: false, pending, reason: 'failed' };
}

async function countOrZero(count: () => Promise<number>): Promise<number> {
  try { return await count(); } catch { return 0; }
}
