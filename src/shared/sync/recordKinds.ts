// Every record kind kept in the shared record tables and synced as one Automerge document per record: the academic kinds,
// tasks, events and files. Tasks, events and files have no fixed fields or parent, because they can move between modules.
import { academicRecordKinds, type AcademicRecords, type RecordKind } from '../features/academic/domain/academicRecords';
import { eventFieldsSchema, eventRecordSchema, type EventRecord } from '../features/events/domain/event';
import { attachmentFieldsSchema, attachmentRecordSchema, attachmentVersionRecordSchema, type AttachmentRecord, type AttachmentVersionRecord } from '../features/files/domain/attachment';
import * as v from 'valibot';
import { taskFieldsSchema, taskRecordSchema, type TaskRecord } from '../features/tasks/domain/task';

export type SyncedRecords = AcademicRecords & { task: TaskRecord; event: EventRecord; attachment: AttachmentRecord; attachmentVersion: AttachmentVersionRecord };
export type RecordType = keyof SyncedRecords;

export const recordKinds: Record<RecordType, RecordKind> = {
  ...academicRecordKinds,
  task: { schema: taskRecordSchema, fields: taskFieldsSchema, fixed: [], parent: null },
  event: { schema: eventRecordSchema, fields: eventFieldsSchema, fixed: [], parent: null },
  attachment: { schema: attachmentRecordSchema, fields: attachmentFieldsSchema, fixed: [], parent: null },
  attachmentVersion: { schema: attachmentVersionRecordSchema, fields: v.strictObject({}), fixed: ['attachmentId'], parent: 'attachmentId' },
};

export const recordTypes = Object.keys(recordKinds) as RecordType[];
