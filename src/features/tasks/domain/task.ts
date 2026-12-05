// Task record types, task categories and deadline rules (entered local time, its timezone and the matching UTC instant).
import { CalendarDateTime, parseDate, toCalendarDateTime, toZoned } from '@internationalized/date';

export type TaskStatus = 'pending' | 'ongoing' | 'done';

export type Deadline = {
  instant: string;
  originalTimezone: string;
  enteredDate: string;
  enteredTime: string;
};

export type TaskRecord = {
  schemaVersion: 1;
  id: string;
  appDataId: string;
  moduleId: string | null;
  title: string;
  category: string;
  status: TaskStatus;
  deadline: Deadline | null;
};

const taskStatuses: readonly TaskStatus[] = ['pending', 'ongoing', 'done'];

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
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const deadline = value as Record<string, unknown>;
  if (Object.keys(deadline).length !== 4) return false;
  const { instant, originalTimezone, enteredDate, enteredTime } = deadline;
  if (typeof instant !== 'string' || typeof originalTimezone !== 'string'
    || typeof enteredDate !== 'string' || typeof enteredTime !== 'string') return false;
  try {
    return createDeadline(enteredDate, enteredTime, originalTimezone).instant === instant;
  } catch {
    return false;
  }
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && (taskStatuses as readonly string[]).includes(value);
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
