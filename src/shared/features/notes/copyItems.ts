// Copies folders, notes and files in the caller's transaction. Each copy is a new record of its own: a file's names the same
// stored contents, so nothing is stored or uploaded twice, and a PDF's has its own annotations and pictures. A note's starts from the
// same text and file links with its own images.
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import { listedPlace, readLiveRecords, RecordDeletedError } from '../../sync/liveRecords';
import type { RecordScope } from '../../sync/localRecords';
import { readUpdate, replaceImages } from '../../sync/notes/noteText';
import { appendTextIn, readSavedText } from '../../sync/notes/noteTextStore';
import type { Place, Placement } from '../../sync/placement';
import type { RecordDocumentStore } from '../../sync/recordDocumentStore';
import type { AttachmentRecord } from '../files/domain/attachment';
import type { ContentLinkRecord } from '../files/domain/contentLink';
import type { AnnotationRecord } from '../pdf/domain/annotation';
import { noteTitle, type FolderRecord, type NoteRecord } from './domain/note';
import type { ItemRef } from './folderContents';

type NewPlace = { moduleId: string | null; folderId: string | null };

/** Returns the copies of the chosen items, without those of what is inside folders. */
export async function copyItemsIn(tx: SqlExecutor, store: RecordDocumentStore, scope: RecordScope, items: readonly ItemRef[],
  to: Place, placement: Placement): Promise<ItemRef[]> {
  const live = await readLiveRecords(tx, scope);
  const target: NewPlace = { moduleId: to.moduleId, folderId: to.folderId ?? null };
  const create = async (type: ItemRef['type'], record: FolderRecord | NoteRecord | AttachmentRecord): Promise<ItemRef> => {
    await store.saveAllInTransaction(tx, [{ requestId: `create:${record.id}`, type, id: record.id, command: { kind: 'create', record } }] as
      Parameters<RecordDocumentStore['saveAllInTransaction']>[1]);
    return { type, id: record.id };
  };
  const find = <T>({ type, id }: ItemRef) => live.find(item => item.type === type && item.record.id === id)?.record as T | undefined;

  const copyFile = async (file: AttachmentRecord, place: NewPlace, filename: string): Promise<ItemRef> => {
    const copy = await create('attachment', { ...file, ...place, id: crypto.randomUUID(), filename, createdAt: new Date().toISOString() });
    for (const { type, record } of live) {
      if (type !== 'annotation' || (record as AnnotationRecord).attachmentId !== file.id) continue;
      const { imageId } = record as AnnotationRecord;
      const image = imageId === null ? undefined : find<AttachmentRecord>({ type: 'attachment', id: imageId });
      const annotation: AnnotationRecord = { ...record as AnnotationRecord, id: crypto.randomUUID(), attachmentId: copy.id,
        imageId: image ? (await copyFile(image, place, image.filename)).id : imageId };
      await store.saveAllInTransaction(tx, [{ requestId: `create:${annotation.id}`, type: 'annotation', id: annotation.id, command: { kind: 'create', record: annotation } }]);
    }
    return copy;
  };

  const copyLinks = async (from: string, id: string) => {
    const linked = live.flatMap(({ type, record }) => type === 'contentLink' ? [record as ContentLinkRecord] : [])
      .filter(({ source, target }) => source.type === 'note' && source.id === from && target.type === 'attachment');
    for (const fileId of new Set(linked.map(link => link.target.id))) {
      const record: ContentLinkRecord = { schemaVersion: 1, id: crypto.randomUUID(), appDataId: scope.appDataId,
        source: { type: 'note', id }, target: { type: 'attachment', id: fileId } };
      await store.saveAllInTransaction(tx, [{ requestId: `link:${record.id}`, type: 'contentLink', id: record.id, command: { kind: 'create', record } }]);
    }
  };

  const copyNote = async (note: NoteRecord, place: NewPlace, title: string) => {
    const copy = await create('note', { ...note, ...place, id: crypto.randomUUID(), title });
    await copyLinks(note.id, copy.id);
    const { update, contentVersion } = await readSavedText(tx, scope, note.id);
    if (!update) return copy;
    const images = new Map<string, string>();
    for (const id of readUpdate(update).imageIds) {
      const image = find<AttachmentRecord>({ type: 'attachment', id });
      if (image?.embedded) images.set(id, (await copyFile(image, place, image.filename)).id);
    }
    await appendTextIn(tx, scope, copy.id, replaceImages(update, images), contentVersion, { uploadNow: true });
    return copy;
  };

  const copyFolder = async (folder: FolderRecord, place: NewPlace, name: string): Promise<ItemRef> => {
    const copy = await create('folder', { ...folder, id: crypto.randomUUID(), moduleId: place.moduleId, parentFolderId: place.folderId, name });
    const inside = { moduleId: place.moduleId, folderId: copy.id };
    for (const { type, record } of live) {
      if (type !== 'folder' && type !== 'note' && type !== 'attachment') continue;
      if (listedPlace(record as FolderRecord | NoteRecord | AttachmentRecord, placement).folderId !== folder.id) continue;
      if (type === 'folder') await copyFolder(record as FolderRecord, inside, (record as FolderRecord).name);
      else if (type === 'note') await copyNote(record as NoteRecord, inside, (record as NoteRecord).title);
      // A pasted image is copied with its note.
      else if (!(record as AttachmentRecord).embedded) await copyFile(record as AttachmentRecord, inside, (record as AttachmentRecord).filename);
    }
    return copy;
  };

  const copies: ItemRef[] = [];
  for (const item of items) {
    const record = find<FolderRecord | NoteRecord | AttachmentRecord>(item);
    if (!record) throw new RecordDeletedError();
    const stays = record.moduleId === target.moduleId && listedPlace(record, placement).folderId === target.folderId;
    const named = (name: string) => stays ? `Copy of ${name}` : name;
    if (item.type === 'folder') copies.push(await copyFolder(record as FolderRecord, target, named((record as FolderRecord).name)));
    else if (item.type === 'note') copies.push(await copyNote(record as NoteRecord, target, stays ? named(noteTitle(record as NoteRecord)) : (record as NoteRecord).title));
    else copies.push(await copyFile(record as AttachmentRecord, target, named((record as AttachmentRecord).filename)));
  }
  return copies;
}
