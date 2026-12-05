// One bounded manual Drive sync run: prepare pending task snapshots, publish them, then discover and apply other devices' files.
import type { Database } from '../../data/sqlite/sqlTypes';
import { canonicalJson } from '../encoding';
import type { TaskDocumentStore } from '../taskDocumentStore';
import {
  DriveContentError, DriveTransportError, ResponseLimitError, transportMarker,
  type DriveFile, type DriveScope, type DriveTransport,
} from './driveTransport';
import { decodeTaskSnapshot, encodeTaskSnapshot, SnapshotError, type SnapshotLimits, type ValidatedTaskSnapshot } from './taskSnapshot';
import { createTaskTransportStore, type InboxEntry, type Progress } from './taskTransportStore';

type PagedProgress = Progress & { page: NonNullable<Progress['page']> };

export async function createManualTaskSync(options: {
  database: Database; tasks: TaskDocumentStore; transport: DriveTransport; scope: DriveScope;
  limits: SnapshotLimits; onRemoteCommit?: () => void; workBudget?: number;
}) {
  const { database, tasks, transport } = options;
  const scope = { ...options.scope }, limits = { ...options.limits };
  if (transport.accountSub !== scope.accountSub) throw new Error('Drive account scope mismatch');
  const state = await createTaskTransportStore(database, tasks, scope);
  const budget = options.workBudget ?? 100;
  if (!Number.isSafeInteger(budget) || budget < 1) throw new Error('Invalid manual sync work budget');
  let active = true, running = false;

  async function current() {
    if (!active || transport.accountSub !== scope.accountSub) throw new Error('Transport session is no longer active');
    await state.guard();
  }
  const matches = (properties: Record<string, unknown>) => properties.moddueTransport === transportMarker
    && properties.appDataId === scope.appDataId && properties.generation === String(scope.generation);

  async function ensureProgress(): Promise<void> {
    if (await state.progress()) return;
    const baseline = await transport.startCursor();
    await current();
    await state.setProgress(null, { phase: 'listing', baseline, token: null });
  }

  // Prepares one immutable snapshot per pending task version, unless that version is already prepared.
  async function freezePending(): Promise<void> {
    const frozen = await state.publications();
    for (const candidate of (await tasks.pending()).slice(0, budget)) {
      if (frozen.some(item => item.taskId === candidate.taskId && item.token === candidate.token)) continue;
      await current();
      const fileId = await transport.generateId();
      await current();
      const body = await encodeTaskSnapshot(fileId, scope, candidate.taskId, candidate.bytes, limits);
      const snapshot = await decodeTaskSnapshot(body, fileId, scope, limits);
      if (candidate.token !== canonicalJson(snapshot.view.heads)) throw new Error('Pending task head token mismatch');
      await state.freeze({ fileId, taskId: candidate.taskId, token: candidate.token, body });
    }
  }

  // Uploads each prepared snapshot, then reads it back before acknowledging the pending task version.
  async function publishFrozen(): Promise<number> {
    let published = 0;
    for (const publication of (await state.publications()).slice(0, budget)) {
      await current();
      try {
        await transport.create(publication.fileId, scope, publication.body, publication.taskId);
      } catch (error) {
        // A timeout, conflict or server error may hide a committed create, so the read-back below decides.
        const ambiguous = error instanceof DriveTransportError && (error.status === 0 || error.status === 409 || error.status >= 500);
        if (!ambiguous) throw error;
      }
      await current();
      const metadata = await transport.metadata(publication.fileId);
      await current();
      if (!matches(metadata.properties) || metadata.size !== new TextEncoder().encode(publication.body).length) throw new Error('Drive publication metadata mismatch');
      const body = await transport.download(publication.fileId, limits.envelopeBytes);
      await current();
      if (body !== publication.body) throw new Error('Drive publication bytes differ; local work remains pending');
      await state.published(publication);
      published++;
    }
    return published;
  }

  // Each step either saves the next discovery page or handles one file from the saved page.
  async function discover(): Promise<{ applied: number; complete: boolean }> {
    let applied = 0;
    for (let work = 0; work < budget; work++) {
      await current();
      const progress = (await state.progress())!;
      if (!progress.page) {
        if (await loadPage(progress)) return { applied, complete: true };
        continue;
      }
      if (await handleFile(progress as PagedProgress)) applied++;
      if (progress.page.final && progress.page.index + 1 === progress.page.files.length) return { applied, complete: true };
    }
    return { applied, complete: false };
  }

  // Lists matching files first, then follows Changes from the saved baseline. Returns true once discovery is caught up.
  async function loadPage(progress: Progress): Promise<boolean> {
    let files: DriveFile[], after: Progress, final = false;
    if (progress.phase === 'listing') {
      const page = await transport.list(scope, progress.token ?? undefined);
      await current();
      if (page.next && page.next === progress.token) throw new Error('Drive listing repeated its page token');
      files = page.files.map(id => ({ id, removed: false }));
      after = page.next ? { ...progress, token: page.next } : { phase: 'changes', baseline: progress.baseline, token: progress.baseline };
    } else {
      const page = await transport.changes(progress.token!);
      await current();
      if (page.next === progress.token) throw new Error('Drive Changes repeated its page token');
      files = page.files;
      after = { ...progress, token: page.next ?? page.cursor };
      final = page.next === null;
    }
    if (!files.length) {
      await state.setProgress(progress, after);
      return final;
    }
    await state.setProgress(progress, { ...progress, page: { files, index: 0, after, final } });
    return false;
  }

  // Stages the file in the inbox once, then applies it or records why it was set aside. Returns true when local data changed.
  async function handleFile(progress: PagedProgress): Promise<boolean> {
    const file = progress.page.files[progress.page.index];
    let entry = await state.entry(file.id);
    if (!entry) {
      entry = await fetchEntry(file);
      await current();
      await state.stage(file.id, entry);
    }
    let snapshot: ValidatedTaskSnapshot | undefined;
    if (entry.classification === 'downloaded') {
      try {
        snapshot = await decodeTaskSnapshot(entry.body!, file.id, scope, limits);
      } catch (error) {
        if (!(error instanceof SnapshotError)) throw error;
        entry = { ...entry, classification: error.classification };
      }
    }
    if (!await state.apply(progress, entry, snapshot)) return false;
    try { options.onRemoteCommit?.(); } catch { /* A listener cannot fail committed remote application. */ }
    return true;
  }

  async function fetchEntry(file: DriveFile): Promise<InboxEntry> {
    if (file.removed) return { body: null, classification: 'ignored' };
    try {
      const metadata = await transport.metadata(file.id);
      await current();
      if (!matches(metadata.properties)) return { body: null, classification: 'ignored' };
      if (metadata.size > limits.envelopeBytes) return { body: null, classification: 'oversize' };
      return { body: await transport.download(file.id, limits.envelopeBytes), classification: 'downloaded' };
    } catch (error) {
      if (error instanceof ResponseLimitError) return { body: null, classification: 'oversize' };
      if (error instanceof DriveContentError) return { body: null, classification: 'invalid' };
      if (error instanceof DriveTransportError && error.status === 404) return { body: null, classification: 'unavailable' };
      throw error;
    }
  }

  return {
    async disconnect() { active = false; await state.disconnect(); },
    async sync(): Promise<{ published: number; applied: number; attention: number; more: boolean }> {
      if (running) throw new Error('Manual sync is already running');
      running = true;
      try {
        await current();
        await ensureProgress();
        await freezePending();
        const published = await publishFrozen();
        const { applied, complete } = await discover();
        await current();
        const attention = await state.attention();
        const more = !complete || (await tasks.pending()).length > 0 || (await state.publications()).length > 0;
        return { published, applied, attention, more };
      } finally { running = false; }
    },
  };
}
