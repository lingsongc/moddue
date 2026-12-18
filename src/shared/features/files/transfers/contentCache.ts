// The download cache: which file contents on this device are safe to clear, clearing the least recently opened past a
// limit or all of them on request, and how much space files use, with the parts available offline and only on this device. Safe to clear means a Google account is connected, the
// contents are confirmed in Drive for this dataset, and no live file kept available offline names them. Clearing removes
// only this device's copy; the file stays listed and downloads again when opened.
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { readLocalScope } from '../../../sync/localRecords';
import type { AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { AttachmentRecord, AttachmentVersionRecord } from '../domain/attachment';
import { withContentLock } from './contentLocks';

/** onlyHereBytes: copies not available offline that Clear can't free yet, because they aren't confirmed in Google Drive. */
export type StorageUse = { totalBytes: number; offlineBytes: number; onlyHereBytes: number };
type CacheOptions = { database: Database; contents: AttachmentContentStore; limitBytes?: number; now?: () => number; onChange?: () => void };
type Candidate = { contentRef: string; size: number; openedAt: number };

const defaultLimit = 1024 * 1024 * 1024;
// Android may still be showing a file this recent in another app, so trimming leaves it.
const recentMs = 10 * 60 * 1000;

export function createContentCache(options: CacheOptions) {
  const { database, contents } = options;
  const limit = options.limitBytes ?? defaultLimit;
  const now = options.now ?? Date.now;
  // Trims run one at a time, so each counts what the one before it already cleared.
  let trimming: Promise<unknown> = Promise.resolve();

  async function candidates(): Promise<Candidate[]> {
    const scope = await readLocalScope(database);
    if (!(await database.query('SELECT 1 FROM connected_google_account')).length) return [];
    const kept = await keptRefs(database, scope);
    const rows = await database.query(`SELECT c.content_ref, c.byte_size, c.last_opened_at FROM attachment_contents c
      JOIN attachment_uploads u ON u.content_ref = c.content_ref AND u.app_data_id = ? AND u.generation = ? AND u.state = 'done'
      ORDER BY c.last_opened_at, c.content_ref`, [scope.appDataId, scope.generation]);
    return rows.map(row => ({ contentRef: String(row.content_ref), size: Number(row.byte_size), openedAt: Number(row.last_opened_at) }))
      .filter(row => !kept.has(row.contentRef));
  }

  // Forgets the copy only if nothing kept it or opened it since it was chosen, then removes the stored contents, holding the
  // file's lock so a download can't record it in between.
  function clearCopy(candidate: Candidate): Promise<boolean> {
    return withContentLock(candidate.contentRef, () => clearUnlocked(candidate));
  }
  async function clearUnlocked(candidate: Candidate): Promise<boolean> {
    let cleared = false;
    await database.transaction(async tx => {
      const scope = await readLocalScope(tx);
      if ((await keptRefs(tx, scope)).has(candidate.contentRef)) return;
      await tx.execute('DELETE FROM attachment_contents WHERE content_ref = ? AND last_opened_at = ?', [candidate.contentRef, candidate.openedAt]);
      cleared = Number((await tx.query('SELECT changes() AS n'))[0].n) > 0;
    });
    if (cleared) await contents.remove(candidate.contentRef);
    return cleared;
  }

  return {
    async usage(): Promise<StorageUse> {
      const scope = await readLocalScope(database);
      const kept = await keptRefs(database, scope);
      const clearable = new Set((await candidates()).map(candidate => candidate.contentRef));
      const rows = await database.query('SELECT content_ref, byte_size FROM attachment_contents');
      return rows.reduce<StorageUse>((use, row) => {
        const ref = String(row.content_ref);
        const size = Number(row.byte_size);
        return {
          totalBytes: use.totalBytes + size,
          offlineBytes: use.offlineBytes + (kept.has(ref) ? size : 0),
          onlyHereBytes: use.onlyHereBytes + (!kept.has(ref) && !clearable.has(ref) ? size : 0),
        };
      }, { totalBytes: 0, offlineBytes: 0, onlyHereBytes: 0 });
    },

    trim(): Promise<number> {
      const run = trimming.catch(() => {}).then(trimOnce);
      trimming = run;
      return run;
    },

    async clear(): Promise<number> {
      let freed = 0;
      for (const candidate of await candidates()) if (await clearCopy(candidate)) freed += candidate.size;
      if (freed) options.onChange?.();
      return freed;
    },
  };

  async function trimOnce(): Promise<number> {
    const all = await candidates();
    let held = all.reduce((sum, item) => sum + item.size, 0);
    let freed = 0;
    for (const candidate of all) {
      if (held <= limit) break;
      if (candidate.openedAt > now() - recentMs) continue;
      if (await clearCopy(candidate)) {
        held -= candidate.size;
        freed += candidate.size;
      }
    }
    if (freed) options.onChange?.();
    return freed;
  }
}

async function keptRefs(executor: SqlExecutor, scope: { appDataId: string; generation: number }): Promise<Set<string>> {
  return new Set((await availableOfflineVersions(executor, scope)).map(version => version.contentRef));
}

/** Live versions of files kept available offline, by their own mark or their folder's; a file counts as deleted while its module is. */
export async function availableOfflineVersions(executor: SqlExecutor, scope: { appDataId: string; generation: number }): Promise<AttachmentVersionRecord[]> {
  const marks = await executor.query('SELECT kind, target_id FROM available_offline WHERE app_data_id = ? AND generation = ?',
    [scope.appDataId, scope.generation]);
  if (!marks.length) return [];
  const files = new Set(marks.filter(row => row.kind === 'file').map(row => String(row.target_id)));
  const folders = new Set(marks.filter(row => row.kind === 'folder').map(row => String(row.target_id)));
  const views = await executor.query(`SELECT entity_type, entity_id, record_json, deleted FROM sync_record_views
    WHERE app_data_id = ? AND generation = ? AND entity_type IN ('attachment', 'attachmentVersion', 'module')`, [scope.appDataId, scope.generation]);
  const deletedModules = new Set(views.filter(row => row.entity_type === 'module' && Number(row.deleted) === 1).map(row => String(row.entity_id)));
  const keptFiles = new Set(views.filter(row => row.entity_type === 'attachment' && Number(row.deleted) === 0)
    .map(row => JSON.parse(String(row.record_json)) as AttachmentRecord)
    .filter(file => !(file.moduleId && deletedModules.has(file.moduleId)))
    .filter(file => files.has(file.id) || folders.has(file.moduleId ?? ''))
    .map(file => file.id));
  return views.filter(row => row.entity_type === 'attachmentVersion' && Number(row.deleted) === 0)
    .map(row => JSON.parse(String(row.record_json)) as AttachmentVersionRecord)
    .filter(version => keptFiles.has(version.attachmentId));
}
