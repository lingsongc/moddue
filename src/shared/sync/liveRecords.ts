// Which stored records are live. A deleted module stays one deletion: its classes, tasks and events keep their own documents
// unchanged and count as deleted for as long as the module is. A deleted folder does the same for everything in it, and a
// deleted PDF for its annotations.
import type { SqlExecutor } from '../data/sqlite/sqlTypes';
import type { FolderRecord } from '../features/notes/domain/note';
import { FolderDeletedError, placementOf, readPlacement, type Place, type Placement } from './placement';
import type { RecordScope } from './localRecords';
import type { RecordType, SyncedRecords } from './recordKinds';

export type LiveRecord = { type: RecordType; record: SyncedRecords[RecordType] };

/** The module is in the bin, so saving into it would put the change there unseen. */
export class ModuleDeletedError extends Error {
  constructor() {
    super('The module is deleted.');
    this.name = 'ModuleDeletedError';
  }
}

/** The record is in the bin, where an edit would go unseen. */
export class RecordDeletedError extends Error {
  constructor() {
    super('The record is deleted.');
    this.name = 'RecordDeletedError';
  }
}

/** The place stored in a record: its own, or a folder's parent. */
export function placeOf(record: { moduleId: string | null; folderId?: string | null } | FolderRecord): Place {
  return { moduleId: record.moduleId, folderId: 'parentFolderId' in record ? record.parentFolderId : record.folderId };
}

/** Where every device lists a record, after missing folders and folders moved into each other are resolved. */
export function listedPlace(record: { moduleId: string | null; folderId?: string | null } | FolderRecord, placement: Placement): Place {
  const { moduleId } = record;
  return { moduleId, folderId: 'parentFolderId' in record ? placement.path({ moduleId, folderId: record.id }).at(-2)?.id ?? null
    : placement.folderOf(placeOf(record)) };
}

/** Refuses a place in a deleted module or folder. */
export function checkPlaceLive(placement: Placement, place: Place): void {
  if (placement.isModuleDeleted(place.moduleId)) throw new ModuleDeletedError();
  if (placement.isDeleted(place)) throw new FolderDeletedError();
}

// Every live record in the dataset, ordered by kind and ID. A record whose module or folder hasn't arrived yet counts as
// live, and so does an annotation whose PDF hasn't; a link counts only while both its ends are live. Annotations can hold
// long drawings, so a caller that doesn't need them leaves them out.
export async function readLiveRecords(executor: SqlExecutor, scope: RecordScope, options: { withoutAnnotations?: boolean } = {}): Promise<LiveRecord[]> {
  const rows = await executor.query(`SELECT entity_type, entity_id, record_json, deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=?${options.withoutAnnotations ? " AND entity_type<>'annotation'" : ''} ORDER BY entity_type, entity_id`, [scope.appDataId, scope.generation]);
  const placement = placementOf(rows);
  const live = rows.filter(row => Number(row.deleted) === 0)
    .map(row => ({ type: String(row.entity_type), record: JSON.parse(String(row.record_json)) }) as LiveRecord)
    .filter(({ record }) => !('moduleId' in record && placement.isDeleted(listedPlace(record, placement))));
  const keys = new Set(live.map(({ type, record }) => `${type}:${record.id}`));
  const arrived = new Set(rows.filter(row => row.entity_type === 'attachment').map(row => String(row.entity_id)));
  return live.filter(({ record }) => {
    if ('source' in record) return keys.has(`${record.source.type}:${record.source.id}`) && keys.has(`${record.target.type}:${record.target.id}`);
    return !('attachmentId' in record) || !arrived.has(record.attachmentId) || keys.has(`attachment:${record.attachmentId}`);
  });
}

/** Whether a task, event, note or file is here and neither it nor the module or a folder above it is deleted. */
export async function isItemLive(executor: SqlExecutor, scope: RecordScope, type: 'task' | 'event' | 'note' | 'attachment', id: string): Promise<boolean> {
  const [row] = await executor.query('SELECT record_json, deleted FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?',
    [scope.appDataId, scope.generation, type, id]);
  if (!row || Number(row.deleted) === 1) return false;
  return !(await readPlacement(executor, scope)).isDeleted(placeOf(JSON.parse(String(row.record_json)) as Place));
}

/** Whether a module can take new items: General, or a module this dataset has and that isn't deleted. */
export async function isModuleLive(executor: SqlExecutor, scope: RecordScope, moduleId: string | null): Promise<boolean> {
  if (moduleId === null) return true;
  const [row] = await executor.query(`SELECT deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='module' AND entity_id=?`, [scope.appDataId, scope.generation, moduleId]);
  return row !== undefined && Number(row.deleted) === 0;
}

/** Refuses a place new items can't go: a module or folder that is deleted or that this dataset doesn't have. */
export async function checkPlaceTakesItems(executor: SqlExecutor, scope: RecordScope, place: Place): Promise<void> {
  if (!await isModuleLive(executor, scope, place.moduleId)) throw new ModuleDeletedError();
  const placement = await readPlacement(executor, scope);
  if (placement.isDeleted(place) || placement.folderOf(place) !== (place.folderId ?? null)) throw new FolderDeletedError();
}
