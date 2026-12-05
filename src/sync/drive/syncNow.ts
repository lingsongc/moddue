// Sync now: one run that picks the cloud dataset, syncs tasks with Drive and reports the result; also offers and runs a merge when this device and the account both have tasks.
import { databaseThrough, type DatabaseConnection } from '../../data/sqlite/databaseConnection';
import type { AccountConnection } from '../google/accountConnection';
import type { GoogleGrant } from '../google/credentials';
import { createTaskDocumentStore } from '../taskDocumentStore';
import { resolveCloudDataset } from './cloudDataset';
import { createDriveTransport, DriveTransportError, type DatasetClaimTransport, type DriveTransport } from './driveTransport';
import { createManualTaskSync } from './manualTaskSync';
import { mergeIntoCloudDataset } from './mergeDataset';
import { interimSnapshotLimits } from './snapshotLimits';

export type SyncState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; published: number; received: number; attention: number; more: boolean; localTasks: number }
  | { status: 'error'; message: string }
  | { status: 'merge-offer'; claimId: string; localTasks: number; cloudTasks: number | null }
  | { status: 'paused' };

export interface SyncNow {
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
  sync(): Promise<void>;
  merge(claimId: string): Promise<void>;
  cancelMerge(): void;
  reset(): void;
}

interface SyncNowOptions {
  account: Pick<AccountConnection, 'grant' | 'reportRejected'>;
  connection: DatabaseConnection;
  openTransport?: (grant: GoogleGrant) => Promise<DriveTransport & DatasetClaimTransport>;
  countTasks: () => Promise<number>;
  onRemoteCommit?: () => void;
}

const messages = {
  reconnect: 'Reconnect Google to sync.',
  otherAccount: 'This device’s tasks are linked to a different Google account. Syncing with this account is paused until switching accounts is available. Your tasks stay on this device.',
  cloudMissing: 'Moddue’s data in this Google account can’t be found. Syncing is paused. Your tasks stay on this device.',
  rejected: 'Google access ended. Reconnect to sync.',
  offline: "Couldn't reach Google. Your tasks are safe on this device. Try again when you're online.",
  failed: 'Sync stopped before finishing. Your tasks are safe on this device. Try again.',
};

export function createSyncNow(options: SyncNowOptions): SyncNow {
  const { account, connection, countTasks } = options;
  const openTransport = options.openTransport ?? (grant => createDriveTransport(grant, grant.account.sub));
  const listeners = new Set<() => void>();
  let state: SyncState = { status: 'idle' };
  let pending: Promise<void> | null = null;

  function setState(next: SyncState) {
    state = next;
    for (const listener of listeners) listener();
  }

  // Runs one sync; a merge, when given, happens first with the same Drive session.
  async function run(mergeClaimId?: string): Promise<SyncState> {
    const grant = account.grant();
    if (!grant) return { status: 'error', message: messages.reconnect };
    const transport = await openTransport(grant);
    const database = databaseThrough(connection);
    if (mergeClaimId) await mergeIntoCloudDataset(database, transport, mergeClaimId);
    const dataset = await resolveCloudDataset(database, transport);
    if (dataset.status === 'blocked') {
      if (dataset.reason === 'local-data' || dataset.reason === 'lost-race') {
        const { winner } = dataset;
        const listing = await transport.listTaskIds({ accountSub: transport.accountSub, appDataId: winner.appDataId, generation: winner.generation });
        return { status: 'merge-offer', claimId: winner.id, localTasks: await countTasks(), cloudTasks: listing.unlabelled ? null : listing.taskIds.length };
      }
      const reasons = { 'other-account': messages.otherAccount, 'cloud-missing': messages.cloudMissing };
      return { status: 'error', message: reasons[dataset.reason] };
    }
    const tasks = await createTaskDocumentStore(database, dataset.scope);
    const runner = await createManualTaskSync({
      database, tasks, transport, scope: dataset.scope, limits: interimSnapshotLimits, onRemoteCommit: options.onRemoteCommit,
    });
    try {
      const result = await runner.sync();
      return { status: 'done', published: result.published, received: result.applied, attention: result.attention, more: result.more, localTasks: await countTasks() };
    } finally {
      await runner.disconnect().catch(() => {});
    }
  }

  function start(mergeClaimId?: string) {
    pending ??= (async () => {
      setState({ status: 'running' });
      setState(await run(mergeClaimId).catch(error => failure(error, () => run().catch(retryError => failure(retryError)))));
    })().finally(() => { pending = null; });
    return pending;
  }

  // A 401 that silent renewal fixed gets one retry; otherwise the error becomes a message.
  async function failure(error: unknown, retry?: () => Promise<SyncState>): Promise<SyncState> {
    if (!(error instanceof DriveTransportError)) return { status: 'error', message: messages.failed };
    if (error.status === 401) {
      await account.reportRejected();
      if (retry && account.grant()) return retry();
      return { status: 'error', message: messages.rejected };
    }
    return { status: 'error', message: error.status === 0 ? messages.offline : error.message };
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    sync: () => start(),
    merge: claimId => start(claimId),
    cancelMerge() {
      if (state.status === 'merge-offer') setState({ status: 'paused' });
    },
    reset() {
      if (state.status !== 'running') setState({ status: 'idle' });
    },
  };
}
