import type { Database } from '../../data/sqlite/sqlTypes';
import type { TaskDocumentStore } from '../taskDocumentStore';
import { canonicalTaskValue } from '../taskDocument';
import { DriveContentError, DriveTransportError, ResponseLimitError, transportMarker, type DriveScope, type DriveTransport } from './driveTransport';
import { decodeTaskSnapshot, encodeTaskSnapshot, SnapshotError, type SnapshotLimits, type ValidatedTaskSnapshot } from './taskSnapshot';
import { createTaskTransportStore, type InboxEntry, type Progress } from './taskTransportStore';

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

  return {
    async disconnect() { active = false; await state.disconnect(); },
    async sync(): Promise<{ published: number; applied: number; attention: number; more: boolean }> {
      if (running) throw new Error('Manual sync is already running');
      running = true;
      try {
        await current();
        let progress = await state.progress();
        if (!progress) {
          const baseline = await transport.startCursor();
          await current();
          progress = { phase: 'listing', baseline, token: null };
          await state.setProgress(null, progress);
        }

        const frozen = await state.publications();
        const pending = await tasks.pending();
        for (const candidate of pending.slice(0, budget)) {
          if (frozen.some(item => item.taskId === candidate.taskId && item.token === candidate.token)) continue;
          await current();
          const fileId = await transport.generateId();
          await current();
          const body = await encodeTaskSnapshot(fileId, scope, candidate.taskId, candidate.bytes, limits);
          const snapshot = await decodeTaskSnapshot(body, fileId, scope, limits);
          if (candidate.token !== canonicalTaskValue(snapshot.view.heads)) throw new Error('Pending task head token mismatch');
          await state.freeze({ fileId, taskId: candidate.taskId, token: candidate.token, body });
        }

        let published = 0, applied = 0, complete = false;
        for (const publication of (await state.publications()).slice(0, budget)) {
          await current();
          try { await transport.create(publication.fileId, scope, publication.body); }
          catch (error) {
            if (!(error instanceof DriveTransportError) || ![0, 409].includes(error.status) && error.status < 500) throw error;
            // A timeout/conflict may represent a committed create. Verify this exact immutable object.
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

        for (let work = 0; work < budget; work++) {
          await current();
          progress = (await state.progress())!;
          if (!progress.page) {
            let files: { id: string; removed: boolean }[], after: Progress, final = false;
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
              if (final) { complete = true; break; }
              continue;
            }
            await state.setProgress(progress, { ...progress, page: { files, index: 0, after, final } });
            continue;
          }

          const file = progress.page.files[progress.page.index];
          let entry = await state.entry(file.id);
          if (!entry) {
            if (file.removed) entry = { body: null, classification: 'ignored' };
            else {
              try {
                const metadata = await transport.metadata(file.id);
                await current();
                if (!matches(metadata.properties)) entry = { body: null, classification: 'ignored' };
                else if (metadata.size > limits.envelopeBytes) entry = { body: null, classification: 'oversize' };
                else entry = { body: await transport.download(file.id, limits.envelopeBytes), classification: 'downloaded' };
              } catch (error) {
                if (error instanceof ResponseLimitError) entry = { body: null, classification: 'oversize' };
                else if (error instanceof DriveContentError) entry = { body: null, classification: 'invalid' };
                else if (error instanceof DriveTransportError && error.status === 404) entry = { body: null, classification: 'unavailable' };
                else throw error;
              }
            }
            await current();
            await state.stage(file.id, entry);
          }
          let snapshot: ValidatedTaskSnapshot | undefined;
          if (entry.classification === 'downloaded') {
            try { snapshot = await decodeTaskSnapshot(entry.body!, file.id, scope, limits); }
            catch (error) {
              if (!(error instanceof SnapshotError)) throw error;
              entry = { ...entry, classification: error.classification };
            }
          }
          if (await state.apply(progress, entry, snapshot)) {
            applied++;
            try { options.onRemoteCommit?.(); } catch { /* A listener cannot fail committed remote application. */ }
          }
          if (progress.page.final && progress.page.index + 1 === progress.page.files.length) { complete = true; break; }
        }
        await current();
        return { published, applied, attention: await state.attention(), more: !complete || (await tasks.pending()).length > 0 || (await state.publications()).length > 0 };
      } finally { running = false; }
    },
  };
}
