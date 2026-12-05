// Task record schemas and types, task categories and deadline rules (entered local time, its timezone and the matching UTC instant).
import { CalendarDateTime, parseDate, toCalendarDateTime, toZoned } from '@internationalized/date';
import * as v from 'valibot';

export const deadlineSchema = v.pipe(
  v.strictObject({ instant: v.string(), originalTimezone: v.string(), enteredDate: v.string(), enteredTime: v.string() }, 'Invalid task deadline'),
  v.check(matchesEnteredTime, 'Invalid task deadline'),
);
export const taskStatusSchema = v.picklist(['pending', 'ongoing', 'done'], 'Invalid task status');

/** The editable task fields as stored; text values must not be blank. */
export const taskFieldsSchema = v.strictObject({
  title: nonBlank('Enter a valid task title.'),
  moduleId: v.nullable(nonBlank('Invalid module ID')),
  category: nonBlank('Invalid task type'),
  status: taskStatusSchema,
  deadline: v.nullable(deadlineSchema),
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
export type TaskRecord = v.InferOutput<typeof taskRecordSchema>;
export type NewTask = v.InferInput<typeof newTaskSchema>;

// Master list; each education level will offer a subset, and the list can grow.
export const taskCategories = [
  { id: 'assignment', label: 'Assignment' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'exam', label: 'Exam' },
  { id: 'tutorial', label: 'Tutorial' },
  { id: 'homework', label: 'Homework' },
  { id: 'admin', label: 'Admin' },
  { id: 'event', label: 'Event' },
] as const;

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

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
const instantPattern = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00Z$/;

export function createDeadline(enteredDate: string, enteredTime: string | null | undefined, timezone: string): Deadline {
  const time = enteredTime ?? defaultDeadlineTime;
  const timeMatch = timePattern.exec(time);
  if (!timeMatch) throw new Error('Invalid deadline time');
  const date = parseRealDate(enteredDate);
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

/** True when the stored instant is exactly what the entered local date/time means in its timezone. */
export function isConsistentDeadline(value: unknown): value is Deadline {
  return v.is(deadlineSchema, value);
}

function matchesEnteredTime(deadline: { instant: string; originalTimezone: string; enteredDate: string; enteredTime: string }): boolean {
  try {
    return createDeadline(deadline.enteredDate, deadline.enteredTime, deadline.originalTimezone).instant === deadline.instant;
  } catch {
    return false;
  }
}

function nonBlank(message: string) {
  return v.pipe(v.string(message), v.check(value => value.trim() !== '', message));
}

function parseRealDate(value: string) {
  if (!datePattern.test(value)) throw new Error('Invalid deadline date');
  let date;
  try { date = parseDate(value); } catch { throw new Error('Invalid deadline date'); }
  // Reject dates such as 2026-02-30 rather than letting them roll into another day.
  if (date.toString() !== value) throw new Error('Invalid deadline date');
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
