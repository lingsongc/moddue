// Every record kind kept in the shared record tables and synced as one Automerge document per record: the academic kinds
// and tasks. Tasks have no fixed fields or parent, because a task can move between modules.
import { academicRecordKinds, type AcademicRecords, type RecordKind } from '../features/academic/domain/academicRecords';
import { taskFieldsSchema, taskRecordSchema, type TaskRecord } from '../features/tasks/domain/task';

export type SyncedRecords = AcademicRecords & { task: TaskRecord };
export type RecordType = keyof SyncedRecords;

export const recordKinds: Record<RecordType, RecordKind> = {
  ...academicRecordKinds,
  task: { schema: taskRecordSchema, fields: taskFieldsSchema, fixed: [], parent: null },
};

export const recordTypes = Object.keys(recordKinds) as RecordType[];
