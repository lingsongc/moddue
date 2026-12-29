// Handbook, module, timetable and slot record schemas, matching docs/schemas, and how the shared record store keeps each
// kind: its editable fields, the fields that never change after creation and the field that names its parent.
import * as v from 'valibot';
import { parseRealDate } from '../../../time/realDate';

const nonBlank = (message: string) => v.pipe(v.string(message), v.check(text => text.trim().length > 0, message));
const optionalText = (message: string) => v.nullable(nonBlank(message));
const date = v.pipe(v.string('Invalid date'), v.isoDate('Invalid date'), v.check(text => parseRealDate(text) !== null, 'Invalid date'));
const localTime = v.pipe(v.string('Invalid time'), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Invalid time'));
// A class that runs to midnight ends at 24:00, since a slot never crosses into the next day.
const slotEndTime = v.pipe(v.string('Invalid time'), v.regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Invalid time'));
const timezone = v.pipe(v.string('Invalid timezone'), v.check(isTimezone, 'Invalid timezone'));
const base = { schemaVersion: v.literal(1, 'Unsupported record version'), id: nonBlank('Invalid record ID'), appDataId: nonBlank('Invalid dataset ID') };

export const educationLevelIds = ['secondary', 'jc', 'polytechnic', 'university'] as const;
export const academicPeriodIds = ['semester-1', 'semester-2', 'trimester-1', 'trimester-2', 'trimester-3'] as const;
export const specialWeekKinds = ['recess', 'reading', 'finals', 'march-holidays', 'june-holidays', 'september-holidays'] as const;

const dateRange = (message: string) => v.pipe(v.strictObject({ start: date, end: date }, message),
  v.check(range => range.start <= range.end, message));
const specialWeek = v.pipe(v.strictObject({ kind: v.picklist(specialWeekKinds, 'Invalid special week'), start: date, end: date }, 'Invalid special week'),
  v.check(week => week.start <= week.end, 'Special week ends before it starts'));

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
  teachingPeriod: v.nullable(dateRange('Teaching period ends before it starts')),
  specialWeeks: v.pipe(v.array(specialWeek, 'Invalid special weeks'),
    v.check(weeks => new Set(weeks.map(week => week.kind)).size === weeks.length, 'Repeated special week'),
    v.check(weeks => weeks.every((week, i) => i === 0 || weeks[i - 1].end < week.start), 'Special weeks overlap or are out of order')),
});
export const moduleFields = v.strictObject({
  code: optionalText('Invalid module code'),
  name: optionalText('Invalid module name'),
  colour: optionalText('Invalid module colour'),
});
const weekPattern = v.nullable(v.variant('kind', [
  v.strictObject({ kind: v.picklist(['all', 'odd', 'even']) }),
  v.strictObject({ kind: v.literal('selected'), weeks: v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(1))), v.minLength(1),
    v.check(weeks => new Set(weeks).size === weeks.length, 'Repeated week')) }),
], 'Invalid week pattern'));
export const slotFields = v.strictObject({
  moduleId: nonBlank('Invalid module ID'),
  weekday: v.picklist(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], 'Invalid weekday'),
  startTime: localTime,
  endTime: slotEndTime,
  timezone,
  location: optionalText('Invalid location'),
  sessionType: optionalText('Invalid class type'),
  classNumber: optionalText('Invalid class group'),
  weekPattern,
});

export const handbookRecordSchema = v.pipe(v.strictObject({ ...base, ...handbookFields.entries }, 'Invalid Handbook'),
  v.check(record => !record.startDate || !record.endDate || record.startDate <= record.endDate, 'Handbook ends before it starts'),
  v.check(record => !record.teachingPeriod || ((!record.startDate || record.startDate <= record.teachingPeriod.start)
    && (!record.endDate || record.teachingPeriod.end <= record.endDate)), 'Teaching period is outside the Handbook period'),
  v.check(record => record.specialWeeks.every(week => record.teachingPeriod
    && record.teachingPeriod.start <= week.start && week.end <= record.teachingPeriod.end), 'Special week is outside the teaching period'));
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
export type RecordKind = {
  schema: v.GenericSchema;
  fields: v.StrictObjectSchema<v.ObjectEntries, undefined>;
  fixed: readonly string[];
  parent: string | null;
  /** Long text kept as one value. Automerge keeps other text character by character, which makes every check of a long one slow. */
  whole?: readonly string[];
  /** Save receipts recognise a retry by a hash, because full copies of a large record would pile up with every save. */
  smallReceipts?: true;
};

export const academicRecordKinds: Record<AcademicRecordType, RecordKind> = {
  handbook: { schema: handbookRecordSchema, fields: handbookFields, fixed: [], parent: null },
  module: { schema: moduleRecordSchema, fields: moduleFields, fixed: ['handbookId'], parent: 'handbookId' },
  timetable: { schema: timetableRecordSchema, fields: v.strictObject({}), fixed: ['handbookId'], parent: 'handbookId' },
  slot: { schema: slotRecordSchema, fields: slotFields, fixed: ['timetableId'], parent: 'timetableId' },
};

function isTimezone(text: string): boolean {
  try { return new Intl.DateTimeFormat('en', { timeZone: text }).resolvedOptions().timeZone.length > 0; }
  catch { return false; }
}
