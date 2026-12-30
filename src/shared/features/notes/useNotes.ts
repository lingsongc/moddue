// Reads what the Notes pages show, refreshed whenever saved data changes: everything in folders, and one note with the
// folder it is in.
import { useLocalQuery } from '../../data/localQueries';
import type { FolderState, Place } from '../../sync/placement';
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { attachmentRepository } from '../files/data-access/attachmentStore';
import { folderRepository, noteRepository } from './data-access/noteStore';
import type { NoteRecord } from './domain/note';
import type { FolderLibrary } from './folderContents';

/** modules are those of the open Handbook. offlineModules (null for General) and offlineFolders are kept available offline. */
export type NotesLibrary = FolderLibrary & { modules: ModuleRecord[]; offlineModules: (string | null)[]; offlineFolders: string[]; connected: boolean };

export function useNotesLibrary() {
  return useLocalQuery<NotesLibrary>(['notes-library'], async () => {
    const [{ files, modules, offlineFolders: offlineModules, offlineNoteFolders: offlineFolders, connected }, notes, folders, placement] =
      await Promise.all([attachmentRepository.list(), noteRepository.list(), folderRepository.list(), folderRepository.placement()]);
    return { files, modules, offlineModules, offlineFolders, connected, notes, folders, placement };
  });
}

export type OpenNote = { note: NoteRecord; deleted: boolean; folder: FolderState | null };

/** Null when the note isn't on this device. */
export function useNote(id: string) {
  return useLocalQuery<OpenNote | null>(['note', id], async () => {
    const found = await noteRepository.load(id);
    if (!found) return null;
    const above = (await folderRepository.placement()).path(found.note);
    return { ...found, folder: above.at(-1) ?? null };
  });
}

/** How a place is kept available offline: by its own mark, by one above it, or not at all. */
export function offlineState({ moduleId, folderId }: Place, { placement, offlineModules, offlineFolders }: NotesLibrary): 'own' | 'above' | null {
  if (!folderId) return offlineModules.includes(moduleId) ? 'own' : null;
  if (offlineModules.includes(moduleId)) return 'above';
  if (placement.path({ moduleId, folderId }).some(folder => folder.id !== folderId && offlineFolders.includes(folder.id))) return 'above';
  return offlineFolders.includes(folderId) ? 'own' : null;
}

export const moduleLabel = ({ code, name }: Pick<ModuleRecord, 'code' | 'name'>) => [code, name].filter(Boolean).join(' ');

export const moduleName = (modules: readonly ModuleRecord[], moduleId: string | null) => {
  if (moduleId === null) return 'General';
  const module = modules.find(item => item.id === moduleId);
  return module?.code ?? module?.name ?? 'Module';
};

/** A place in words, such as "CS2040S › Week 2", leaving out what is above the folder being searched; null for that folder itself. */
export function locationName(place: Place, { placement, modules }: Pick<NotesLibrary, 'placement' | 'modules'>, within: Place | null): string | null {
  const names = [moduleName(modules, place.moduleId), ...placement.path(place).map(folder => folder.name)];
  return names.slice(within ? 1 + placement.path(within).length : 0).join(' › ') || null;
}

export function placeName(place: Place, { placement, modules }: Pick<NotesLibrary, 'placement' | 'modules'>): string {
  return placement.path(place).at(-1)?.name ?? moduleName(modules, place.moduleId);
}
