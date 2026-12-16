// Task record schemas and types, task categories and deadline rules (entered local time, its timezone and the matching UTC instant).
import { CalendarDateTime, toCalendarDateTime, toZoned } from '@internationalized/date';
import * as v from 'valibot';
import { parseRealDate } from '../../../time/realDate';

// A deadline is valid only when its instant is exactly what the entered local date and time mean in its timezone.
export const deadlineSchema = v.pipe(
  v.strictObject({ instant: v.string(), originalTimezone: v.string(), enteredDate: v.string(), enteredTime: v.string() }, 'Invalid task deadline'),
  v.check(matchesEnteredTime, 'Invalid task deadline'),
);
/** Absent and null both mean no description; records are validated as stored, without filling in a default. */
export const descriptionSchema = v.optional(v.nullable(v.string('Invalid description')));
export const maxDescriptionLength = 5000;
const taskStatusSchema = v.picklist(['pending', 'ongoing', 'done'], 'Invalid task status');

/** The editable task fields as stored; text values must not be blank. */
export const taskFieldsSchema = v.strictObject({
  title: nonBlank('Enter a valid task title.'),
  moduleId: v.nullable(nonBlank('Invalid module ID')),
  category: nonBlank('Invalid task type'),
  status: taskStatusSchema,
  deadline: v.nullable(deadlineSchema),
  /** An exam's start; the deadline is its end. Absent and null mean no start. */
  start: v.optional(v.nullable(deadlineSchema)),
  description: descriptionSchema,
});

export const taskRecordSchema = v.strictObject({
  schemaVersion: v.literal(1, 'Unsupported task version'),
  id: nonBlank('Invalid task ID'),
  appDataId: nonBlank('Invalid dataset ID'),
  ...taskFieldsSchema.entries,
}, 'Invalid task');

/** What a caller supplies to create a task; unknown keys are dropped and the title is trimmed. */
export const newTaskSchema = v.object({
  ...taskFieldsSchema.entries,
  id: nonBlank('Invalid task ID'),
  title: v.pipe(v.string('Enter a valid task title.'), v.trim(), v.nonEmpty('Enter a valid task title.')),
}, 'Invalid task');

export type Deadline = v.InferOutput<typeof deadlineSchema>;
export type TaskStatus = v.InferOutput<typeof taskStatusSchema>;
export const taskStatusLabels: Record<TaskStatus, string> = { pending: 'Pending', ongoing: 'Ongoing', done: 'Done' };
export type TaskRecord = v.InferOutput<typeof taskRecordSchema>;
export type NewTask = v.InferInput<typeof newTaskSchema>;

// Master list; each education level offers a subset, and the list can grow.
export const taskCategories = [
  { id: 'assignment', label: 'Assignment' },
  { id: 'homework', label: 'Homework' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'exam', label: 'Exam' },
  { id: 'tutorial', label: 'Tutorial' },
  { id: 'admin', label: 'Admin' },
] as const;

/** The name shown for a task type; a type this version doesn't know shows its stored ID. */
export function taskCategoryLabel(id: string): string {
  return taskCategories.find(category => category.id === id)?.label ?? id;
}

export type TaskCategory = (typeof taskCategories)[number]['id'];

const categoriesByLevel: Record<string, TaskCategory[]> = {
  university: ['assignment', 'quiz', 'exam', 'tutorial', 'admin'],
  polytechnic: ['assignment', 'quiz', 'exam', 'tutorial', 'admin'],
  jc: ['homework', 'quiz', 'exam', 'tutorial', 'admin'],
  secondary: ['homework', 'quiz', 'exam', 'admin'],
};

// The task types the open Handbook's education level offers, in the master list's order; every type until the Handbook loads.
export function taskCategoriesFor(educationLevel: string | null): (typeof taskCategories)[number][] {
  const offered = educationLevel ? categoriesByLevel[educationLevel] : undefined;
  return offered ? taskCategories.filter(category => offered.includes(category.id)) : [...taskCategories];
}

export const defaultDeadlineTime = '23:59';

/** The entered local time is skipped or repeated by a clock change, so the user must choose. */
export class DeadlineTimeError extends Error {
  constructor(readonly reason: 'nonexistent' | 'ambiguous') {
    super(reason === 'nonexistent'
      ? 'The deadline time does not exist in this timezone.'
      : 'The deadline time occurs twice in this timezone.');
    this.name = 'DeadlineTimeError';
  }
}

/** Years before this are typing slips, such as a two-digit year. */
export const earliestYear = 2000;
export const clockChangeErrors: Record<DeadlineTimeError['reason'], string> = {
  nonexistent: 'This time is skipped by a clock change. Choose another time.',
  ambiguous: 'This time happens twice because of a clock change. Choose another time.',
};

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
const instantPattern = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00Z$/;

export function createDeadline(enteredDate: string, enteredTime: string | null | undefined, timezone: string): Deadline {
  const time = enteredTime ?? defaultDeadlineTime;
  const timeMatch = timePattern.exec(time);
  if (!timeMatch) throw new Error('Invalid deadline time');
  const date = parseDeadlineDate(enteredDate);
  if (!isValidTimeZone(timezone)) throw new Error('Invalid deadline timezone');
  const local = new CalendarDateTime(date.year, date.month, date.day, Number(timeMatch[1]), Number(timeMatch[2]));
  const earlier = toZoned(local, timezone, 'earlier');
  const later = toZoned(local, timezone, 'later');
  if (toCalendarDateTime(earlier).compare(local) !== 0) throw new DeadlineTimeError('nonexistent');
  if (earlier.compare(later) !== 0) throw new DeadlineTimeError('ambiguous');
  const instant = earlier.toDate().toISOString().replace('.000Z', 'Z');
  if (!instantPattern.test(instant)) throw new Error('Deadline instant is not minute-aligned');
  return { instant, originalTimezone: timezone, enteredDate, enteredTime: time };
}

function matchesEnteredTime(deadline: { instant: string; originalTimezone: string; enteredDate: string; enteredTime: string }): boolean {
  try {
    return createDeadline(deadline.enteredDate, deadline.enteredTime, deadline.originalTimezone).instant === deadline.instant;
  } catch {
    return false;
  }
}

export function nonBlank(message: string) {
  return v.pipe(v.string(message), v.check(value => value.trim() !== '', message));
}

function parseDeadlineDate(value: string) {
  const date = parseRealDate(value);
  if (!date) throw new Error('Invalid deadline date');
  return date;
}

function isValidTimeZone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}
