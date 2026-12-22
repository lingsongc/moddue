// Which stored records are live. A deleted module stays one deletion: its classes, tasks and events keep their own documents
// unchanged and count as deleted for as long as the module is.
import type { SqlExecutor } from '../data/sqlite/sqlTypes';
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

// Every live record in the dataset, ordered by kind and ID. A record whose module hasn't arrived yet counts as live; a link
// counts only while both its ends are live.
export async function readLiveRecords(executor: SqlExecutor, scope: RecordScope): Promise<LiveRecord[]> {
  const rows = await executor.query(`SELECT entity_type, entity_id, record_json, deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=? ORDER BY entity_type, entity_id`, [scope.appDataId, scope.generation]);
  const deletedModules = new Set(rows.filter(row => row.entity_type === 'module' && Number(row.deleted) === 1).map(row => String(row.entity_id)));
  const live = rows.filter(row => Number(row.deleted) === 0)
    .map(row => ({ type: String(row.entity_type), record: JSON.parse(String(row.record_json)) }) as LiveRecord)
    .filter(({ record }) => !('moduleId' in record && record.moduleId !== null && deletedModules.has(record.moduleId)));
  const keys = new Set(live.map(({ type, record }) => `${type}:${record.id}`));
  return live.filter(({ type, record }) => type !== 'contentLink' || ('source' in record
    && keys.has(`${record.source.type}:${record.source.id}`) && keys.has(`${record.target.type}:${record.target.id}`)));
}

/** Whether a folder can take new items: General, or a module this dataset has and that isn't deleted. */
export async function isModuleLive(executor: SqlExecutor, scope: RecordScope, moduleId: string | null): Promise<boolean> {
  if (moduleId === null) return true;
  const [row] = await executor.query(`SELECT deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='module' AND entity_id=?`, [scope.appDataId, scope.generation, moduleId]);
  return row !== undefined && Number(row.deleted) === 0;
}

export async function isModuleDeleted(executor: SqlExecutor, scope: RecordScope, moduleId: string | null): Promise<boolean> {
  if (moduleId === null) return false;
  const [row] = await executor.query(`SELECT deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='module' AND entity_id=?`, [scope.appDataId, scope.generation, moduleId]);
  return Number(row?.deleted ?? 0) === 1;
}
