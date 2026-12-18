// Every record kind kept in the shared record tables and synced as one Automerge document per record: the academic kinds,
// tasks, events, files and links. Tasks, events and files have no fixed fields or parent, because they can move between modules.
import { academicRecordKinds, type AcademicRecords, type RecordKind } from '../features/academic/domain/academicRecords';
import { eventFieldsSchema, eventRecordSchema, type EventRecord } from '../features/events/domain/event';
import { attachmentFieldsSchema, attachmentRecordSchema, attachmentVersionRecordSchema, type AttachmentRecord, type AttachmentVersionRecord } from '../features/files/domain/attachment';
import { contentLinkRecordSchema, type ContentLinkRecord } from '../features/files/domain/contentLink';
import * as v from 'valibot';
import { taskFieldsSchema, taskRecordSchema, type TaskRecord } from '../features/tasks/domain/task';

export type SyncedRecords = AcademicRecords & { task: TaskRecord; event: EventRecord; attachment: AttachmentRecord; attachmentVersion: AttachmentVersionRecord;
  contentLink: ContentLinkRecord };
export type RecordType = keyof SyncedRecords;

export const recordKinds: Record<RecordType, RecordKind> = {
  ...academicRecordKinds,
  task: { schema: taskRecordSchema, fields: taskFieldsSchema, fixed: [], parent: null },
  event: { schema: eventRecordSchema, fields: eventFieldsSchema, fixed: [], parent: null },
  attachment: { schema: attachmentRecordSchema, fields: attachmentFieldsSchema, fixed: [], parent: null },
  attachmentVersion: { schema: attachmentVersionRecordSchema, fields: v.strictObject({}), fixed: ['attachmentId'], parent: 'attachmentId' },
  // A link has two ends and no editable fields, so it has no parent and only delete and restore change it.
  contentLink: { schema: contentLinkRecordSchema, fields: v.strictObject({}), fixed: [], parent: null },
};

export const recordTypes = Object.keys(recordKinds) as RecordType[];
