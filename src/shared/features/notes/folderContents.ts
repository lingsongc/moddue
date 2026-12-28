// What a folder shows and in what order: its subfolders, then its notes, then its files; and what a search covers. Also how
// many notes and files are in a place, and the key each item has in lists and selections.
import type { Place, Placement } from '../../sync/placement';
import { listedPlace, placeOf } from '../../sync/liveRecords';
import type { ListedFile } from '../files/data-access/attachmentRepository';
import { fileListView } from '../files/fileListView';
import type { ListedNote } from './data-access/noteRepository';
import { noteTitle, type FolderRecord } from './domain/note';
import { foldText, hasWords, searchWords, type SearchText } from './noteSearch';

export type ItemRef = { type: 'folder' | 'note' | 'attachment'; id: string };
export type FolderLibrary = { placement: Placement; folders: FolderRecord[]; notes: ListedNote[]; files: ListedFile[] };
export type FolderContents = { path: ReturnType<Placement['path']>; folders: FolderRecord[]; notes: ListedNote[]; files: ListedFile[] };
export type ListedItem = { type: 'folder'; folder: FolderRecord } | { type: 'note'; note: ListedNote } | { type: 'attachment'; file: ListedFile };
export type ItemKind = 'note' | 'pdf' | 'image';
export type ItemFilter = { query: string; kinds: readonly ItemKind[] };

export function folderContents(place: Place, { placement, folders, notes, files }: FolderLibrary): FolderContents {
  const folderId = placement.folderOf(place);
  const isHere = (record: Parameters<typeof placeOf>[0]) => record.moduleId === place.moduleId && listedPlace(record, placement).folderId === folderId;
  return { path: placement.path(place), folders: folders.filter(isHere), notes: notes.filter(item => isHere(item.note)),
    files: files.filter(file => isHere(file.attachment)) };
}

/** Everything in the places at any depth, which is what a search covers. */
export function searchedContents(places: readonly Place[], { placement, folders, notes, files }: FolderLibrary): FolderContents {
  const isIn = (record: Parameters<typeof placeOf>[0]) => places.some(place => isWithin(listedPlace(record, placement), place, placement));
  return { path: [], folders: folders.filter(isIn), notes: notes.filter(item => isIn(item.note)), files: files.filter(file => isIn(file.attachment)) };
}

/** Folders by name, notes by last edit and files newest first. A kind filter leaves folders out. A search needs every word
 *  in the name, or for a note in its title or text, and puts notes with them all in the title first. */
export function shownItems({ folders, notes, files }: FolderContents, { query, kinds }: ItemFilter, texts?: ReadonlyMap<string, SearchText>): ListedItem[] {
  const words = searchWords(query);
  const matches = (name: string) => hasWords(foldText(name), words);
  const inTitle = new Set(notes.filter(item => matches(noteTitle(item.note))));
  const inNote = (item: ListedNote) => inTitle.has(item)
    || hasWords(`${foldText(noteTitle(item.note))}\n${texts?.get(item.note.id)?.folded ?? ''}`, words);
  const fileKinds = kinds.filter(kind => kind !== 'note');
  return [
    ...kinds.length ? [] : folders.filter(folder => matches(folder.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(folder => ({ type: 'folder' as const, folder })),
    ...kinds.length && !kinds.includes('note') ? [] : notes.filter(inNote)
      .sort((a, b) => Number(inTitle.has(b)) - Number(inTitle.has(a)) || b.editedAt - a.editedAt).map(note => ({ type: 'note' as const, note })),
    ...kinds.length && !fileKinds.length ? [] : fileListView(files, { query, kinds: fileKinds }).map(file => ({ type: 'attachment' as const, file })),
  ];
}

/** Every note and file in a place, at any depth. */
export function filesWithin(place: Place, { placement, files }: Pick<FolderLibrary, 'placement' | 'files'>): ListedFile[] {
  return files.filter(file => isWithin(placeOf(file.attachment), place, placement));
}

export function countWithin(place: Place, library: FolderLibrary): number {
  return filesWithin(place, library).length + library.notes.filter(item => isWithin(placeOf(item.note), place, library.placement)).length;
}

function isWithin(item: Place, place: Place, placement: Placement): boolean {
  return item.moduleId === place.moduleId && (!place.folderId || placement.path(item).some(folder => folder.id === place.folderId));
}

export const itemsLabel = (count: number) => count === 1 ? '1 item' : `${count} items`;

export function refOf(item: ListedItem): ItemRef {
  if (item.type === 'folder') return { type: 'folder', id: item.folder.id };
  return item.type === 'note' ? { type: 'note', id: item.note.note.id } : { type: 'attachment', id: item.file.attachment.id };
}

export function nameOf(item: ListedItem): string {
  if (item.type === 'folder') return item.folder.name;
  return item.type === 'note' ? noteTitle(item.note.note) : item.file.attachment.filename;
}

export function placeOfItem(item: ListedItem, placement: Placement): Place {
  return listedPlace(item.type === 'folder' ? item.folder : item.type === 'note' ? item.note.note : item.file.attachment, placement);
}

export const itemKey = ({ type, id }: ItemRef) => `${type}:${id}`;
