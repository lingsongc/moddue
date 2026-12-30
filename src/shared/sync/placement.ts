// Where folders, notes and files are, and which count as deleted, worked out the same way for every list, count, cache and
// merge. Nothing is written: a folder that is missing, or in another module, counts as the module's top level, and folders
// moved into each other are cut at the one with the lowest ID, so every device shows the same.
import type { SqlExecutor } from '../data/sqlite/sqlTypes';
import type { FolderRecord } from '../features/notes/domain/note';
import type { RecordScope } from './localRecords';

/** folderId is null or absent at the module's top level; moduleId is null in General. */
export type Place = { moduleId: string | null; folderId?: string | null };
export type FolderState = Pick<FolderRecord, 'id' | 'moduleId' | 'parentFolderId' | 'name'> & { deleted: boolean };
export interface Placement {
  /** The folder's own state, whatever is above it. */
  folder(id: string): FolderState | null;
  /** The folders above a place, outermost first, after missing, foreign and looping folders are resolved. */
  path(place: Place): FolderState[];
  /** The folder that lists it, or null for the module's top level. */
  folderOf(place: Place): string | null;
  isModuleDeleted(moduleId: string | null): boolean;
  isDeleted(place: Place): boolean;
  /** Whether moving the folder there would put it inside itself. */
  wouldLoop(folderId: string, parentFolderId: string | null): boolean;
}

/** The folder is in the bin or missing, so saving into it would put the change there unseen. */
export class FolderDeletedError extends Error {
  constructor() {
    super('The folder is deleted.');
    this.name = 'FolderDeletedError';
  }
}

export function createPlacement(deletedModules: ReadonlySet<string>, folders: readonly FolderState[]): Placement {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const parentOf = (folder: FolderState): FolderState | null => {
    const parent = folder.parentFolderId === null ? undefined : byId.get(folder.parentFolderId);
    return parent && parent.moduleId === folder.moduleId ? parent : null;
  };

  const path = ({ moduleId, folderId }: Place): FolderState[] => {
    let folder = folderId ? byId.get(folderId) ?? null : null;
    if (folder?.moduleId !== moduleId) folder = null;
    const found: FolderState[] = [];
    while (folder) {
      const start = found.indexOf(folder);
      if (start >= 0) {
        // The loop is everything from the first visit on; its lowest ID becomes a top-level folder.
        const top = found.slice(start).reduce((lowest, item) => item.id < lowest.id ? item : lowest);
        return found.slice(0, found.indexOf(top) + 1).reverse();
      }
      found.push(folder);
      folder = parentOf(folder);
    }
    return found.reverse();
  };
  const isModuleDeleted = (moduleId: string | null) => moduleId !== null && deletedModules.has(moduleId);

  return {
    folder: id => byId.get(id) ?? null,
    path,
    folderOf: place => path(place).at(-1)?.id ?? null,
    isModuleDeleted,
    isDeleted: place => isModuleDeleted(place.moduleId) || path(place).some(folder => folder.deleted),
    wouldLoop: (folderId, parentFolderId) => parentFolderId !== null
      && path({ moduleId: byId.get(folderId)?.moduleId ?? null, folderId: parentFolderId }).some(folder => folder.id === folderId),
  };
}

export async function readPlacement(executor: SqlExecutor, scope: RecordScope): Promise<Placement> {
  return placementOf(await executor.query(`SELECT entity_type, entity_id, record_json, deleted FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type IN ('module', 'folder')`, [scope.appDataId, scope.generation]));
}

/** The placement held in rows of the record views table; rows of other kinds are ignored. */
export function placementOf(rows: readonly Record<string, unknown>[]): Placement {
  const deletedModules = new Set(rows.filter(row => row.entity_type === 'module' && Number(row.deleted) === 1).map(row => String(row.entity_id)));
  return createPlacement(deletedModules, rows.filter(row => row.entity_type === 'folder').map(row => {
    const { id, moduleId, parentFolderId, name } = JSON.parse(String(row.record_json)) as FolderRecord;
    return { id, moduleId, parentFolderId, name, deleted: Number(row.deleted) === 1 };
  }));
}
