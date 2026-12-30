// Sync now: one run that picks the cloud dataset, syncs records and notes' text with Drive, then uploads file contents, and reports the
// result; also offers and runs a merge when this device and the account both have data.
import { databaseThrough, type ManagedDatabase } from '../../data/sqlite/managedDatabase';
import type { Database } from '../../data/sqlite/sqlTypes';
import { isStorageFullError } from '../../data/sqlite/storageErrors';
import type { AccountConnection } from '../google/accountConnection';
import type { GoogleGrant } from '../google/credentials';
import { createNoteVersionStore } from '../notes/noteVersionStore';
import { createNoteVersionSync } from '../notes/noteVersionSync';
import { createRecordDocumentStore } from '../recordDocumentStore';
import { resolveCloudDataset } from './cloudDataset';
import { createDriveTransport, DriveTransportError, type DatasetClaimTransport, type DriveContentTransport, type DriveScope, type DriveTransport } from './driveTransport';
import { createManualRecordSync } from './manualRecordSync';
import { mergeIntoCloudDataset } from './mergeDataset';
import { TransportSessionEndedError } from './recordTransportStore';
import { interimSnapshotLimits } from './snapshotLimits';

// Live tasks, events and Handbooks; a Handbook stands for its modules, timetable and classes.
export type RecordCounts = { tasks: number; events: number; handbooks: number };
export type SyncState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; published: number; received: number; attention: number; tooLarge: number; more: boolean; local: RecordCounts }
  | { status: 'error'; message: string }
  | { status: 'merge-offer'; claimId: string; local: RecordCounts; cloud: RecordCounts | null }
  | { status: 'paused' };

export interface SyncNow {
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
  sync(): Promise<void>;
  /** Sync that also uploads the text of notes still being typed in, for when the user asks or is about to disconnect. */
  syncAll(): Promise<void>;
  merge(claimId: string): Promise<void>;
  cancelMerge(): void;
  reset(): void;
}

interface SyncNowOptions {
  account: Pick<AccountConnection, 'grant' | 'reportRejected'>;
  managedDatabase: ManagedDatabase;
  openTransport?: (grant: GoogleGrant, signal: AbortSignal) => Promise<DriveTransport & DatasetClaimTransport & DriveContentTransport>;
  countRecords: () => Promise<RecordCounts>;
  onRemoteCommit?: () => void;
  /** This note's text was received, or its waiting text was uploaded. */
  onNoteText?: (noteId: string) => void;
  /** Uploads file contents once records have synced, sharing the run's Drive session; reports whether more is left. */
  uploadFiles?: (run: { database: Database; transport: DriveContentTransport; scope: DriveScope; guard: () => Promise<void> }) => Promise<{ more: boolean }>;
}

const messages = {
  reconnect: 'Reconnect Google to sync.',
  otherAccount: 'This device’s data is linked to a different Google account. Syncing with this account is paused until switching accounts is available. Your data stays on this device.',
  cloudMissing: 'Moddue’s data in this Google account can’t be found. Syncing is paused. Your data stays on this device.',
  rejected: 'Google access ended. Reconnect to sync.',
  offline: "Couldn't reach Google. Your data is safe on this device. Try again when you're online.",
  storage: "Couldn't save synced data on this device. Check available storage and try again.",
  failed: 'Sync stopped before finishing. Your data is safe on this device. Try again.',
};

export function createSyncNow(options: SyncNowOptions): SyncNow {
  const { account, managedDatabase, countRecords } = options;
  const openTransport = options.openTransport ?? ((grant, signal) => createDriveTransport(grant, grant.account.sub, { signal }));
  const listeners = new Set<() => void>();
  let state: SyncState = { status: 'idle' };
  let pending: Promise<void> | null = null;
  // Set by a reset during a run, whose result then no longer applies.
  let resetAfterRun = false;
  // The run in progress, so a reset can cancel its Drive requests and end its session.
  let active: { controller: AbortController; runner: { disconnect(): Promise<void> } | null } | null = null;

  function setState(next: SyncState) {
    state = next;
    for (const listener of listeners) listener();
  }

  // Runs one sync; a merge, when given, happens first with the same Drive session.
  async function run(grant: GoogleGrant, mergeClaimId?: string): Promise<SyncState> {
    const current = active!;
    const transport = await openTransport(grant, current.controller.signal);
    const database = databaseThrough(managedDatabase);
    if (mergeClaimId) await mergeIntoCloudDataset(database, transport, mergeClaimId);
    const dataset = await resolveCloudDataset(database, transport);
    if (dataset.status === 'blocked') {
      if (dataset.reason === 'local-data' || dataset.reason === 'lost-race') {
        const { winner } = dataset;
        const listing = await transport.listRecords({ accountSub: transport.accountSub, appDataId: winner.appDataId, generation: winner.generation });
        const cloud = {
          tasks: listing.records.filter(record => record.type === 'task').length,
          events: listing.records.filter(record => record.type === 'event').length,
          handbooks: listing.records.filter(record => record.type === 'handbook').length,
        };
        return { status: 'merge-offer', claimId: winner.id, local: await countRecords(), cloud: listing.unlabelled ? null : cloud };
      }
      const reasons = { 'other-account': messages.otherAccount, 'cloud-missing': messages.cloudMissing };
      return { status: 'error', message: reasons[dataset.reason] };
    }
    const records = await createRecordDocumentStore(database, dataset.scope);
    const { scope } = dataset;
    const notes = createNoteVersionSync({
      store: createNoteVersionStore(database, async () => scope), scope, limits: interimSnapshotLimits, onChange: options.onNoteText,
    });
    const runner = await createManualRecordSync({
      database, records, transport, notes, scope, limits: interimSnapshotLimits, onRemoteCommit: options.onRemoteCommit,
    });
    current.runner = runner;
    try {
      if (current.controller.signal.aborted) throw new TransportSessionEndedError();
      const result = await runner.sync();
      const files = await uploadFiles(database, transport, dataset.scope, runner.guard);
      return {
        status: 'done', published: result.published, received: result.applied, attention: result.attention, tooLarge: result.tooLarge,
        more: result.more || files.more, local: await countRecords(),
      };
    } finally {
      await runner.disconnect().catch(() => {});
    }
  }

  // A file upload that breaks leaves records synced; only an ended session or lapsed access stops the run.
  async function uploadFiles(database: Database, transport: DriveContentTransport, scope: DriveScope, guard: () => Promise<void>) {
    if (!options.uploadFiles) return { more: false };
    try {
      return await options.uploadFiles({ database, transport, scope, guard });
    } catch (error) {
      if (error instanceof TransportSessionEndedError || (error instanceof DriveTransportError && error.status === 401)) throw error;
      console.warn(`File upload stopped: ${error instanceof Error ? error.name : typeof error}`);
      return { more: false };
    }
  }

  function start(mergeClaimId?: string): Promise<void> {
    // A run whose result a reset will discard can't answer a new request, so a fresh run follows it.
    if (pending && resetAfterRun) return pending.then(() => start(mergeClaimId));
    pending ??= (async () => {
      resetAfterRun = false;
      setState({ status: 'running' });
      // Other tabs and windows wait for this run, so one run never ends another's Drive session.
      const result = await navigator.locks.request('moddue-sync', async () => {
        if (resetAfterRun) return { status: 'idle' } as const;
        active = { controller: new AbortController(), runner: null };
        try { return await attempt(mergeClaimId); } finally { active = null; }
      });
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
      // A run whose session ended (disconnect or a newer run) has nothing to report.
      if (error instanceof TransportSessionEndedError) return { status: 'idle' };
      if (!(error instanceof DriveTransportError)) {
        // Only the error's class is logged; messages can quote record data.
        console.warn(`Sync stopped: ${error instanceof Error ? error.name : typeof error}`);
        return { status: 'error', message: isStorageFullError(error) ? messages.storage : messages.failed };
      }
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
    async syncAll() {
      // A run already going may be past the notes, so a run of its own follows it.
      const running = pending;
      // If this fails the text only keeps waiting; the run still reports what is left.
      await createNoteVersionStore(databaseThrough(managedDatabase)).releaseAll().catch(() => {});
      await running;
      return start();
    },
    merge: claimId => start(claimId),
    cancelMerge() {
      if (state.status === 'merge-offer') setState({ status: 'paused' });
    },
    // A running sync stops: its Drive requests are cancelled and its session ends, so nothing more is acknowledged
    // or applied.
    reset() {
      if (state.status !== 'running') { setState({ status: 'idle' }); return; }
      resetAfterRun = true;
      active?.controller.abort();
      void active?.runner?.disconnect().catch(() => {});
    },
  };
}
