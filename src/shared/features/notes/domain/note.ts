// The folder and note record schemas, matching docs/schemas. A folder holds notes, files and other folders and stays in its
// module; a note can move anywhere. A note's text is stored separately, under the note's ID.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';

const base = { schemaVersion: v.literal(1, 'Unsupported record version'), id: nonBlank('Invalid record ID'), appDataId: nonBlank('Invalid dataset ID') };
const moduleId = v.nullable(nonBlank('Invalid module ID'));
const folderId = v.nullable(nonBlank('Invalid folder ID'));

export const folderFieldsSchema = v.strictObject({ name: nonBlank('Enter a folder name.'), parentFolderId: folderId });
export const folderRecordSchema = v.strictObject({ ...base, moduleId, ...folderFieldsSchema.entries }, 'Invalid folder');

export const noteFieldsSchema = v.strictObject({ title: v.string('Invalid title'), moduleId, folderId });
export const noteRecordSchema = v.strictObject({ ...base, ...noteFieldsSchema.entries }, 'Invalid note');

export type FolderRecord = v.InferOutput<typeof folderRecordSchema>;
export type NoteRecord = v.InferOutput<typeof noteRecordSchema>;

export function noteTitle({ title }: Pick<NoteRecord, 'title'>): string {
  return title.trim() || 'Untitled';
}
