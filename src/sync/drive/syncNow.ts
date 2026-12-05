// Sync now: one manual run that picks the cloud dataset, syncs tasks with Drive and reports the result as a message-ready state.
import { databaseThrough, type DatabaseConnection } from '../../data/sqlite/databaseConnection';
import type { AccountConnection } from '../google/accountConnection';
import type { GoogleGrant } from '../google/credentials';
import { createTaskDocumentStore } from '../taskDocumentStore';
import { resolveCloudDataset } from './cloudDataset';
import { createDriveTransport, DriveTransportError, type DatasetClaimTransport, type DriveTransport } from './driveTransport';
import { createManualTaskSync } from './manualTaskSync';
import { interimSnapshotLimits } from './snapshotLimits';

export type SyncState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; published: number; received: number; attention: number; more: boolean; localTasks: number }
  | { status: 'error'; message: string };

export interface SyncNow {
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
  sync(): Promise<void>;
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
  localData: 'This Google account already has Moddue data from another device, and this device has its own tasks. Syncing is paused until merging is available. Your tasks stay on this device.',
  lostRace: "Another device set up this Google account's cloud copy first. Syncing is paused until merging is available. Your tasks stay on this device.",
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

  async function run(): Promise<SyncState> {
    const grant = account.grant();
    if (!grant) return { status: 'error', message: messages.reconnect };
    const transport = await openTransport(grant);
    const database = databaseThrough(connection);
    const dataset = await resolveCloudDataset(database, transport);
    if (dataset.status === 'blocked') {
      const reasons = { 'local-data': messages.localData, 'lost-race': messages.lostRace, 'other-account': messages.otherAccount, 'cloud-missing': messages.cloudMissing };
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

  async function failure(error: unknown): Promise<SyncState> {
    if (!(error instanceof DriveTransportError)) return { status: 'error', message: messages.failed };
    if (error.status === 401) {
      await account.reportRejected();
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
    sync() {
      pending ??= (async () => {
        setState({ status: 'running' });
        setState(await run().catch(failure));
      })().finally(() => { pending = null; });
      return pending;
    },
  };
}
