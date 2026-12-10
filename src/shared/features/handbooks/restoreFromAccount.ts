// Brings an existing Google account's data onto a device with no Handbook, from the welcome page: connect, sync until
// nothing is left to receive, then open the latest Handbook. Reports whether one opened, the account had none, the
// connection didn't happen (its own error shows) or the sync failed.
import type { SyncState } from '../../sync/drive/syncNow';

export type RestoreResult = { kind: 'opened' | 'empty' | 'not-connected' } | { kind: 'failed'; message: string };

type RestoreSteps = {
  connect(): Promise<void>;
  connected(): boolean;
  sync(): Promise<void>;
  syncState(): SyncState;
  openLatestHandbook(): Promise<boolean>;
};

// A sync run receives a page of changes at a time; this many runs covers a large account without looping forever.
const maxRuns = 20;

export async function restoreFromAccount(steps: RestoreSteps): Promise<RestoreResult> {
  await steps.connect();
  if (!steps.connected()) return { kind: 'not-connected' };
  for (let run = 0; run < maxRuns; run++) {
    await steps.sync();
    const state = steps.syncState();
    if (state.status === 'error') return { kind: 'failed', message: state.message };
    if (state.status !== 'done' || !state.more) break;
  }
  return { kind: await steps.openLatestHandbook() ? 'opened' : 'empty' };
}
