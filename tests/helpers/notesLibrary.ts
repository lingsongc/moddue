import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import type { ListedNote } from '../../src/shared/features/notes/data-access/noteRepository';
import type { FolderRecord } from '../../src/shared/features/notes/domain/note';
import type { NotesLibrary } from '../../src/shared/features/notes/useNotes';
import { createPlacement } from '../../src/shared/sync/placement';

const base = { schemaVersion: 1 as const, appDataId: 'data' };

export const folderRecord = (id: string, moduleId: string | null, name: string, parentFolderId: string | null = null): FolderRecord =>
  ({ ...base, id, moduleId, name, parentFolderId });
export const listedNote = (id: string, moduleId: string | null, title: string, folderId: string | null = null): ListedNote =>
  ({ note: { ...base, id, moduleId, title, folderId }, editedAt: 1_796_000_000_000 });

/** What the Notes pages read, with deleted naming the deleted folders. */
export function notesLibrary({ files = [], folders = [], notes = [], modules = [], deleted = [], connected = true, offlineModules = [], offlineFolders = [] }: {
  files?: ListedFile[]; folders?: FolderRecord[]; notes?: ListedNote[]; modules?: ModuleRecord[]; deleted?: string[]; connected?: boolean;
  offlineModules?: (string | null)[]; offlineFolders?: string[] }): NotesLibrary {
  const placement = createPlacement(new Set(), folders.map(folder => ({ ...folder, deleted: deleted.includes(folder.id) })));
  return { files, notes, modules, connected, offlineModules, offlineFolders, placement,
    folders: folders.filter(folder => !placement.isDeleted({ moduleId: folder.moduleId, folderId: folder.id })) };
}
