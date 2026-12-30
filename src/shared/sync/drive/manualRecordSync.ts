// One bounded Drive sync run over every synced record kind and, when given, notes' text: publish what is pending, annotations
// last, then discover and apply other devices' files.
import type { Database } from '../../data/sqlite/sqlTypes';
import { canonicalJson, sha256Hex } from '../encoding';
import type { NoteSyncRun, NoteVersionSync } from '../notes/noteVersionSync';
import type { RecordType } from '../recordKinds';
import type { RecordDocumentStore } from '../recordDocumentStore';
import {
  DriveContentError, DriveTransportError, ResponseLimitError, noteVersionMarker, transportMarker,
  type DriveFile, type DriveFileSubject, type DriveScope, type DriveTransport,
} from './driveTransport';
import { decodeRecordSnapshot, encodeRecordSnapshot, SnapshotError, type SnapshotLimits, type ValidatedRecordSnapshot } from './recordSnapshot';
import { createRecordTransportStore, TransportSessionEndedError, type Progress, type SkipReason } from './recordTransportStore';

/** Received records are announced at most this often, because each announcement reloads every screen. */
const announceGapMs = 500;

export async function createManualRecordSync(options: {
  database: Database; records: RecordDocumentStore; transport: DriveTransport; scope: DriveScope;
  limits: SnapshotLimits; notes?: NoteVersionSync; onRemoteCommit?: () => void; workBudget?: number; now?: () => number;
}) {
  const { database, records, transport, notes, now = Date.now } = options;
  const scope = { ...options.scope }, limits = { ...options.limits };
  if (transport.accountSub !== scope.accountSub) throw new Error('Drive account scope mismatch');
  const state = await createRecordTransportStore(database, records, scope);
  const budget = options.workBudget ?? 100;
  if (!Number.isSafeInteger(budget) || budget < 1) throw new Error('Invalid manual sync work budget');
  let active = true, running = false;
  let announcedAt = -Infinity, isAnnouncementOwed = false;

  // Every transport write also checks the session in its own transaction; this check stops a stale run before more Drive work.
  async function current() {
    if (!active || transport.accountSub !== scope.accountSub) throw new TransportSessionEndedError();
    await state.guard();
  }
  const inScope = (properties: Record<string, unknown>) => properties.appDataId === scope.appDataId && properties.generation === String(scope.generation);

  function announce(): void {
    announcedAt = now();
    isAnnouncementOwed = false;
    try { options.onRemoteCommit?.(); } catch { /* A listener cannot fail committed remote application. */ }
  }

  async function ensureProgress(): Promise<void> {
    if (await state.progress()) return;
    const baseline = await transport.startCursor();
    await state.setProgress(null, { phase: 'listing', baseline, token: null });
  }

  // Uploads a new file and checks what Drive stored: size and checksum, or the bytes when Drive reports no checksum.
  async function upload(fileId: string, body: string, subject: DriveFileSubject): Promise<void> {
    const stored = await transport.create(fileId, scope, body, subject);
    const same = stored.size === new TextEncoder().encode(body).length && (stored.sha256 !== null
      ? stored.sha256 === await sha256Hex(body)
      : await transport.download(fileId, limits.envelopeBytes) === body);
    if (!same) throw new Error('Drive publication bytes differ; local work remains pending');
  }
  const noteRun: NoteSyncRun = {
    run: state.run, generateIds: count => transport.generateIds(count), upload: (fileId, body, noteId) => upload(fileId, body, { noteId }),
  };

  // Uploads each pending record version as a new file under a fresh ID, then acknowledges that version. A failed or unclear upload leaves it
  // pending, so the next run uploads it again as another file; receiving a duplicate changes nothing. A record over the
  // size limit stays pending and is counted, and the run carries on with the others.
  async function publishPending(isWanted: (type: RecordType) => boolean, limit: number): Promise<{ published: number; tooLarge: number; attempted: number }> {
    const pending = (await records.pending()).filter(({ type }) => isWanted(type)).slice(0, limit);
    if (!pending.length) return { published: 0, tooLarge: 0, attempted: 0 };
    const ids = await transport.generateIds(pending.length);
    let published = 0, tooLarge = 0;
    for (const [index, candidate] of pending.entries()) {
      const fileId = ids[index], key = { type: candidate.type, id: candidate.id };
      let body: string, snapshot: ValidatedRecordSnapshot;
      try {
        body = await encodeRecordSnapshot(fileId, scope, key, candidate.bytes, limits);
        snapshot = await decodeRecordSnapshot(body, fileId, scope, limits);
      } catch (error) {
        if (!(error instanceof SnapshotError && error.classification === 'oversize')) throw error;
        tooLarge++;
        continue;
      }
      if (candidate.token !== canonicalJson(snapshot.view.heads)) throw new Error('Pending record head token mismatch');
      await upload(fileId, body, key);
      await state.acknowledge(key, candidate.token);
      published++;
    }
    return { published, tooLarge, attempted: pending.length };
  }

  // Lists matching files first, then follows Changes from the saved baseline. The position moves past a page only once
  // every file on it is handled, so a page read again after a crash re-merges files already applied, which changes
  // nothing. Stops at a page boundary once the run's budget of files is used. A saved listing token Drive rejects
  // restarts the listing once per run; merging files again changes nothing.
  async function discover(): Promise<{ applied: number; complete: boolean }> {
    let applied = 0, handled = 0, relisted = false;
    while (handled < budget) {
      await current();
      const progress = (await state.progress())!;
      let files: DriveFile[], next: Progress, final = false;
      if (progress.phase === 'listing') {
        let page: Awaited<ReturnType<DriveTransport['list']>>;
        try {
          page = await transport.list(scope, progress.token ?? undefined);
        } catch (error) {
          if (relisted || !progress.token || !(error instanceof DriveTransportError && error.status === 400)) throw error;
          relisted = true;
          await state.setProgress(progress, { ...progress, token: null });
          continue;
        }
        if (page.next && page.next === progress.token) throw new Error('Drive listing repeated its page token');
        files = page.files.map(id => ({ id, removed: false }));
        next = page.next ? { ...progress, token: page.next } : { phase: 'changes', baseline: progress.baseline, token: progress.baseline };
      } else {
        const page = await transport.changes(progress.token!);
        if (page.next === progress.token) throw new Error('Drive Changes repeated its page token');
        files = page.files;
        next = { ...progress, token: page.next ?? page.cursor };
        final = page.next === null;
      }
      for (const file of files) {
        if (await handleFile(file)) applied++;
        if (isAnnouncementOwed && now() - announcedAt >= announceGapMs) announce();
      }
      handled += files.length;
      await state.setProgress(progress, next);
      if (final) return { applied, complete: true };
    }
    return { applied, complete: false };
  }

  // Downloads, checks and merges one file, or records why it was set aside. Returns true when local data changed.
  async function handleFile(file: DriveFile): Promise<boolean> {
    if (file.removed) return false;
    let body: string, holdsNote: boolean;
    try {
      const metadata = await transport.metadata(file.id);
      holdsNote = notes !== undefined && metadata.properties.moddueTransport === noteVersionMarker;
      if (!inScope(metadata.properties) || (!holdsNote && metadata.properties.moddueTransport !== transportMarker)) return false;
      if (metadata.size > limits.envelopeBytes) return skip(file.id, 'oversize');
      body = await transport.download(file.id, limits.envelopeBytes);
    } catch (error) {
      if (error instanceof ResponseLimitError) return skip(file.id, 'oversize');
      if (error instanceof DriveContentError) return skip(file.id, 'invalid');
      if (error instanceof DriveTransportError && error.status === 404) return skip(file.id, 'unavailable');
      throw error;
    }
    let snapshot: ValidatedRecordSnapshot;
    try {
      if (holdsNote) return await notes!.receive(noteRun, file.id, body);
      snapshot = await decodeRecordSnapshot(body, file.id, scope, limits);
    } catch (error) {
      if (!(error instanceof SnapshotError)) throw error;
      return skip(file.id, error.classification);
    }
    if (!await state.receive(file.id, snapshot)) return false;
    isAnnouncementOwed = true;
    return true;
  }

  async function skip(fileId: string, reason: SkipReason): Promise<false> {
    await state.skip(fileId, reason);
    return false;
  }

  return {
    /** Throws TransportSessionEndedError once this run's session has ended, for other work sharing the run. */
    guard: current,
    async disconnect() { active = false; await state.disconnect(); },
    async sync(): Promise<{ published: number; applied: number; attention: number; tooLarge: number; more: boolean }> {
      if (running) throw new Error('Manual sync is already running');
      running = true;
      try {
        await current();
        await ensureProgress();
        const sent = await publishPending(type => type !== 'annotation', budget);
        const sentNotes = await notes?.publish(noteRun, budget - sent.attempted) ?? { published: 0, tooLarge: [] };
        // Last, so a long drawing session doesn't hold up a task, a note or the PDF's own record.
        const sentAnnotations = await publishPending(type => type === 'annotation', budget - sent.attempted - sentNotes.published);
        const { applied, complete } = await discover();
        const attention = await state.attention();
        // What is too large to upload stays pending, and text still being typed waits, without needing another run.
        const tooLarge = sent.tooLarge + sentAnnotations.tooLarge;
        const more = !complete || (await records.pending()).length > tooLarge || await notes?.hasMore(noteRun, sentNotes.tooLarge) === true;
        return { published: sent.published + sentNotes.published + sentAnnotations.published, applied, attention, tooLarge: tooLarge + sentNotes.tooLarge.length, more };
      } finally {
        if (isAnnouncementOwed) announce();
        running = false;
      }
    },
  };
}
