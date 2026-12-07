// Handbook, module, timetable and slot record schemas, matching docs/schemas, and how the shared record store keeps each
// kind: its editable fields, the fields that never change after creation and the field that names its parent.
import * as v from 'valibot';

const nonBlank = (message: string) => v.pipe(v.string(message), v.check(text => text.trim().length > 0, message));
const optionalText = (message: string) => v.nullable(nonBlank(message));
const date = v.pipe(v.string('Invalid date'), v.isoDate('Invalid date'), v.check(isRealDate, 'Invalid date'));
const localTime = v.pipe(v.string('Invalid time'), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Invalid time'));
const timezone = v.pipe(v.string('Invalid timezone'), v.check(isTimezone, 'Invalid timezone'));
const base = { schemaVersion: v.literal(1, 'Unsupported record version'), id: nonBlank('Invalid record ID'), appDataId: nonBlank('Invalid dataset ID') };

export const educationLevelIds = ['secondary', 'jc', 'university'] as const;
export const academicPeriodIds = ['semester-1', 'semester-2', 'trimester-1', 'trimester-2', 'trimester-3'] as const;

const handbookFields = v.strictObject({
  name: nonBlank('Enter a Handbook name.'),
  educationLevel: v.picklist(educationLevelIds, 'Invalid education level'),
  studyYear: v.pipe(v.number('Invalid year of study'), v.integer('Invalid year of study'), v.minValue(1, 'Invalid year of study')),
  academicPeriod: v.nullable(v.picklist(academicPeriodIds, 'Invalid academic period')),
  academicYear: optionalText('Invalid academic year'),
  institution: optionalText('Invalid institution'),
  programmeOrLevel: optionalText('Invalid programme or level'),
  startDate: v.nullable(date),
  endDate: v.nullable(date),
});
const moduleFields = v.strictObject({
  code: optionalText('Invalid module code'),
  name: optionalText('Invalid module name'),
  colour: optionalText('Invalid module colour'),
});
const weekPattern = v.nullable(v.variant('kind', [
  v.strictObject({ kind: v.picklist(['all', 'odd', 'even']) }),
  v.strictObject({ kind: v.literal('selected'), weeks: v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(1))), v.minLength(1),
    v.check(weeks => new Set(weeks).size === weeks.length, 'Repeated week')) }),
], 'Invalid week pattern'));
const slotFields = v.strictObject({
  moduleId: nonBlank('Invalid module ID'),
  weekday: v.picklist(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], 'Invalid weekday'),
  startTime: localTime,
  endTime: localTime,
  timezone,
  location: optionalText('Invalid location'),
  sessionType: optionalText('Invalid class type'),
  classNumber: optionalText('Invalid class group'),
  weekPattern,
});

export const handbookRecordSchema = v.pipe(v.strictObject({ ...base, ...handbookFields.entries }, 'Invalid Handbook'),
  v.check(record => !record.startDate || !record.endDate || record.startDate <= record.endDate, 'Handbook ends before it starts'));
export const moduleRecordSchema = v.pipe(v.strictObject({ ...base, handbookId: nonBlank('Invalid Handbook ID'), ...moduleFields.entries }, 'Invalid module'),
  v.check(record => record.code !== null || record.name !== null, 'Enter a module code or name.'));
export const timetableRecordSchema = v.strictObject({ ...base, handbookId: nonBlank('Invalid Handbook ID') }, 'Invalid timetable');
export const slotRecordSchema = v.pipe(v.strictObject({ ...base, timetableId: nonBlank('Invalid timetable ID'), ...slotFields.entries }, 'Invalid class'),
  v.check(record => record.startTime < record.endTime, 'End time must be after start time.'));

export type HandbookRecord = v.InferOutput<typeof handbookRecordSchema>;
export type ModuleRecord = v.InferOutput<typeof moduleRecordSchema>;
export type TimetableRecord = v.InferOutput<typeof timetableRecordSchema>;
export type SlotRecord = v.InferOutput<typeof slotRecordSchema>;
export type AcademicRecords = { handbook: HandbookRecord; module: ModuleRecord; timetable: TimetableRecord; slot: SlotRecord };
export type AcademicRecordType = keyof AcademicRecords;
export type RecordKind = { schema: v.GenericSchema; fields: v.StrictObjectSchema<v.ObjectEntries, undefined>; fixed: readonly string[]; parent: string | null };

export const academicRecordKinds: Record<AcademicRecordType, RecordKind> = {
  handbook: { schema: handbookRecordSchema, fields: handbookFields, fixed: [], parent: null },
  module: { schema: moduleRecordSchema, fields: moduleFields, fixed: ['handbookId'], parent: 'handbookId' },
  timetable: { schema: timetableRecordSchema, fields: v.strictObject({}), fixed: ['handbookId'], parent: 'handbookId' },
  slot: { schema: slotRecordSchema, fields: slotFields, fixed: ['timetableId'], parent: 'timetableId' },
};

function isRealDate(text: string): boolean {
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text);
}

function isTimezone(text: string): boolean {
  try { return new Intl.DateTimeFormat('en', { timeZone: text }).resolvedOptions().timeZone.length > 0; }
  catch { return false; }
}
