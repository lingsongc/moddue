// Every record kind kept in the shared record tables and synced as one Automerge document per record: the academic kinds,
// tasks, events, files, links, folders, notes and PDF annotations. Tasks, events, files and notes have no parent, because they can
// move between modules.
import { academicRecordKinds, type AcademicRecords, type RecordKind } from '../features/academic/domain/academicRecords';
import { eventFieldsSchema, eventRecordSchema, type EventRecord } from '../features/events/domain/event';
import { attachmentFieldsSchema, attachmentFixedFields, attachmentRecordSchema, type AttachmentRecord } from '../features/files/domain/attachment';
import { contentLinkRecordSchema, type ContentLinkRecord } from '../features/files/domain/contentLink';
import { folderFieldsSchema, folderRecordSchema, noteFieldsSchema, noteRecordSchema, type FolderRecord, type NoteRecord } from '../features/notes/domain/note';
import { annotationFieldsSchema, annotationFixedFields, annotationRecordSchema, type AnnotationRecord } from '../features/pdf/domain/annotation';
import * as v from 'valibot';
import { taskFieldsSchema, taskRecordSchema, type TaskRecord } from '../features/tasks/domain/task';

export type SyncedRecords = AcademicRecords & { task: TaskRecord; event: EventRecord; attachment: AttachmentRecord; contentLink: ContentLinkRecord;
  folder: FolderRecord; note: NoteRecord; annotation: AnnotationRecord };
export type RecordType = keyof SyncedRecords;

export const recordKinds: Record<RecordType, RecordKind> = {
  ...academicRecordKinds,
  task: { schema: taskRecordSchema, fields: taskFieldsSchema, fixed: [], parent: null },
  event: { schema: eventRecordSchema, fields: eventFieldsSchema, fixed: [], parent: null },
  attachment: { schema: attachmentRecordSchema, fields: attachmentFieldsSchema, fixed: attachmentFixedFields, parent: null },
  // A folder stays in its module, so moving it never rewrites what it holds.
  folder: { schema: folderRecordSchema, fields: folderFieldsSchema, fixed: ['moduleId'], parent: null },
  note: { schema: noteRecordSchema, fields: noteFieldsSchema, fixed: [], parent: null },
  // A link has two ends and no editable fields, so it has no parent and only delete and restore change it.
  contentLink: { schema: contentLinkRecordSchema, fields: v.strictObject({}), fixed: [], parent: null },
  annotation: { schema: annotationRecordSchema, fields: annotationFieldsSchema, fixed: annotationFixedFields, parent: 'attachmentId',
    whole: ['strokes', 'strokeEdits', 'text'], smallReceipts: true },
};

export const recordTypes = Object.keys(recordKinds) as RecordType[];
