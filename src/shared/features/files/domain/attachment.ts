// The attachment record schema, matching docs/schemas, and the rules for which files can be added.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';

export const attachmentMimeTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
export const maxAttachmentBytes = 50 * 1024 * 1024;

const base = { schemaVersion: v.literal(1, 'Unsupported record version'), id: nonBlank('Invalid record ID'), appDataId: nonBlank('Invalid dataset ID') };

/** The editable attachment fields: its name, the module it belongs to (null for General) and its folder there (null for the top level). */
export const attachmentFieldsSchema = v.strictObject({
  filename: nonBlank('Enter a file name.'),
  moduleId: v.nullable(nonBlank('Invalid module ID')),
  folderId: v.nullable(nonBlank('Invalid folder ID')),
});
/** What describes a file's contents, which never change once it is added. An embedded file is an image pasted into a note, left out of file lists. */
const contentFields = {
  mimeType: v.pipe(v.string(), v.regex(/^[^\s/]+\/[^\s/]+$/, 'Invalid file type')),
  byteSize: v.pipe(v.number(), v.integer(), v.minValue(0, 'Invalid file size')),
  sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/, 'Invalid file hash')),
  contentRef: nonBlank('Invalid content reference'),
  createdAt: v.pipe(v.string(), v.isoTimestamp('Invalid time')),
  embedded: v.boolean('Invalid file'),
};
export const attachmentFixedFields = Object.keys(contentFields);
export const attachmentRecordSchema = v.strictObject({ ...base, ...attachmentFieldsSchema.entries, ...contentFields }, 'Invalid file');

export type AttachmentRecord = v.InferOutput<typeof attachmentRecordSchema>;
export type FileKind = 'pdf' | 'image' | 'other';

export function newFileError(file: { type: string; size: number }): string | null {
  if (!(attachmentMimeTypes as readonly string[]).includes(file.type)) return 'Moddue can add PDF, PNG, JPEG and WebP files.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > maxAttachmentBytes) return 'Files can be up to 50 MB.';
  return null;
}

const typesByExtension: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

// Some browsers and file managers give a dropped or picked file no type, so its name decides it.
export function fileMimeType(filename: string, type: string): string {
  if (type) return type;
  const extension = /\.([^.]+)$/.exec(filename)?.[1]?.toLowerCase();
  return (extension && typesByExtension[extension]) || '';
}

export function fileKind(mimeType: string): FileKind {
  if (mimeType === 'application/pdf') return 'pdf';
  return mimeType.startsWith('image/') ? 'image' : 'other';
}
