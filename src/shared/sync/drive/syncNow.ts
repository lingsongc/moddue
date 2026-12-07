// Sync now: one run that picks the cloud dataset, syncs records with Drive and reports the result; also offers and runs a
// merge when this device and the account both have data.
import { databaseThrough, type DatabaseConnection } from '../../data/sqlite/databaseConnection';
import type { AccountConnection } from '../google/accountConnection';
import type { GoogleGrant } from '../google/credentials';
import { createRecordDocumentStore } from '../recordDocumentStore';
import { resolveCloudDataset } from './cloudDataset';
import { createDriveTransport, DriveTransportError, type DatasetClaimTransport, type DriveTransport } from './driveTransport';
import { createManualRecordSync } from './manualRecordSync';
import { mergeIntoCloudDataset } from './mergeDataset';
import { interimSnapshotLimits } from './snapshotLimits';

// Live tasks and Handbooks; a Handbook stands for its modules, timetable and classes.
export type RecordCounts = { tasks: number; handbooks: number };
export type SyncState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; published: number; received: number; attention: number; more: boolean; local: RecordCounts }
  | { status: 'error'; message: string }
  | { status: 'merge-offer'; claimId: string; local: RecordCounts; cloud: RecordCounts | null }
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
  countRecords: () => Promise<RecordCounts>;
  onRemoteCommit?: () => void;
}

const messages = {
  reconnect: 'Reconnect Google to sync.',
  otherAccount: 'This device’s data is linked to a different Google account. Syncing with this account is paused until switching accounts is available. Your data stays on this device.',
  cloudMissing: 'Moddue’s data in this Google account can’t be found. Syncing is paused. Your data stays on this device.',
  rejected: 'Google access ended. Reconnect to sync.',
  offline: "Couldn't reach Google. Your data is safe on this device. Try again when you're online.",
  failed: 'Sync stopped before finishing. Your data is safe on this device. Try again.',
};

export function createSyncNow(options: SyncNowOptions): SyncNow {
  const { account, connection, countRecords } = options;
  const openTransport = options.openTransport ?? (grant => createDriveTransport(grant, grant.account.sub));
  const listeners = new Set<() => void>();
  let state: SyncState = { status: 'idle' };
  let pending: Promise<void> | null = null;
  // Set by a reset during a run, whose result then no longer applies.
  let resetAfterRun = false;

  function setState(next: SyncState) {
    state = next;
    for (const listener of listeners) listener();
  }

  // Runs one sync; a merge, when given, happens first with the same Drive session.
  async function run(grant: GoogleGrant, mergeClaimId?: string): Promise<SyncState> {
    const transport = await openTransport(grant);
    const database = databaseThrough(connection);
    if (mergeClaimId) await mergeIntoCloudDataset(database, transport, mergeClaimId);
    const dataset = await resolveCloudDataset(database, transport);
    if (dataset.status === 'blocked') {
      if (dataset.reason === 'local-data' || dataset.reason === 'lost-race') {
        const { winner } = dataset;
        const listing = await transport.listRecords({ accountSub: transport.accountSub, appDataId: winner.appDataId, generation: winner.generation });
        const cloud = {
          tasks: listing.records.filter(record => record.type === 'task').length,
          handbooks: listing.records.filter(record => record.type === 'handbook').length,
        };
        return { status: 'merge-offer', claimId: winner.id, local: await countRecords(), cloud: listing.unlabelled ? null : cloud };
      }
      const reasons = { 'other-account': messages.otherAccount, 'cloud-missing': messages.cloudMissing };
      return { status: 'error', message: reasons[dataset.reason] };
    }
    const records = await createRecordDocumentStore(database, dataset.scope);
    const runner = await createManualRecordSync({
      database, records, transport, scope: dataset.scope, limits: interimSnapshotLimits, onRemoteCommit: options.onRemoteCommit,
    });
    try {
      const result = await runner.sync();
      return { status: 'done', published: result.published, received: result.applied, attention: result.attention, more: result.more, local: await countRecords() };
    } finally {
      await runner.disconnect().catch(() => {});
    }
  }

  function start(mergeClaimId?: string): Promise<void> {
    // A run whose result a reset will discard can't answer a new request, so a fresh run follows it.
    if (pending && resetAfterRun) return pending.then(() => start(mergeClaimId));
    pending ??= (async () => {
      resetAfterRun = false;
      setState({ status: 'running' });
      const result = await attempt(mergeClaimId);
      setState(resetAfterRun ? { status: 'idle' } : result);
    })().finally(() => { pending = null; });
    return pending;
  }

  // A 401 for this run's grant is reported; when silent renewal fixes it, the same run (merge included) is retried once.
  async function attempt(mergeClaimId?: string, retried = false): Promise<SyncState> {
    const grant = account.grant();
    if (!grant) return { status: 'error', message: messages.reconnect };
    try {
      return await run(grant, mergeClaimId);
    } catch (error) {
      if (!(error instanceof DriveTransportError)) return { status: 'error', message: messages.failed };
      if (error.status === 401) {
        await account.reportRejected(grant.accessToken);
        if (!retried && account.grant()) return attempt(mergeClaimId, true);
        return { status: 'error', message: messages.rejected };
      }
      return { status: 'error', message: error.status === 0 ? messages.offline : error.message };
    }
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
      if (state.status === 'running') resetAfterRun = true;
      else setState({ status: 'idle' });
    },
  };
}
