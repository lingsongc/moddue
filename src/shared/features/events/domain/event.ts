// Event record schemas, types and date rules: full-day dates, or a timed start and end entered in a timezone.
import { fromDate, toCalendarDate, toCalendarDateTime } from '@internationalized/date';
import * as v from 'valibot';
import { timeToClock } from '../../../time/clockTime';
import { parseRealDate } from '../../../time/realDate';
import { createDeadline, DeadlineTimeError, deadlineSchema, descriptionSchema, earliestYear, nonBlank, type Deadline } from '../../tasks/domain/task';

const realDate = v.pipe(v.string(), v.check(value => parseRealDate(value) !== null, 'Invalid event date'));

// The dates are one value, so a merge never combines parts of two ranges. A full day has no timezone and includes both
// dates; a timed end is the moment the event is over.
const eventWhenSchema = v.variant('allDay', [
  v.pipe(v.strictObject({ allDay: v.literal(true), startDate: realDate, endDate: realDate }),
    v.check(({ startDate, endDate }) => startDate <= endDate, 'Invalid event dates')),
  v.pipe(v.strictObject({ allDay: v.literal(false), start: deadlineSchema, end: deadlineSchema }),
    v.check(({ start, end }) => isBefore(start, end), 'Invalid event times')),
], 'Invalid event dates');

/** The editable event fields as stored; an event's status follows from its dates and is never stored. */
export const eventFieldsSchema = v.strictObject({
  title: nonBlank('Enter a valid event title.'),
  moduleId: v.nullable(nonBlank('Invalid module ID')),
  when: eventWhenSchema,
  description: descriptionSchema,
});

export const eventRecordSchema = v.strictObject({
  schemaVersion: v.literal(1, 'Unsupported event version'),
  id: nonBlank('Invalid event ID'),
  appDataId: nonBlank('Invalid dataset ID'),
  ...eventFieldsSchema.entries,
}, 'Invalid event');

/** What a caller supplies to create an event; unknown keys are dropped and the title is trimmed. */
export const newEventSchema = v.object({
  ...eventFieldsSchema.entries,
  id: nonBlank('Invalid event ID'),
  title: v.pipe(v.string('Enter a valid event title.'), v.trim(), v.nonEmpty('Enter a valid event title.')),
}, 'Invalid event');

export type EventWhen = v.InferOutput<typeof eventWhenSchema>;
export type EventRecord = v.InferOutput<typeof eventRecordSchema>;
export type NewEvent = v.InferInput<typeof newEventSchema>;

/** An event's dates and times as they are typed. */
export type EventWhenEntry = { startDate: string; endDate: string; startTime: string | null; endTime: string | null };

export type EventWhenProblem = {
  field: 'dates' | 'startTime' | 'endTime';
  reason: 'invalid' | 'required' | 'nonexistent' | 'ambiguous' | 'order';
};

/** The entered dates or times can't be an event; names the field to correct. */
export class EventWhenError extends Error {
  constructor(readonly problem: EventWhenProblem) {
    super(`Invalid event ${problem.field}: ${problem.reason}`);
    this.name = 'EventWhenError';
  }
}

const midnight = '00:00';

export function createEventWhen({ startDate, endDate, startTime, endTime }: EventWhenEntry, timezone: string): EventWhen {
  const first = parseRealDate(startDate), last = parseRealDate(endDate);
  // A two-digit year is read as a year in the first century.
  if (!first || !last || first.year < earliestYear || last.year < earliestYear) throw problem('dates', 'invalid');
  if (first.compare(last) > 0) throw problem('dates', 'order');
  if (!startTime && !endTime) return { allDay: true, startDate, endDate };
  if (!startTime) throw problem('startTime', 'required');
  if (!endTime) throw problem('endTime', 'required');
  // Midnight on a single day can only mean the end of that day.
  const endsNextDay = startDate === endDate && endTime === midnight;
  const start = timed('startTime', startDate, startTime, timezone);
  const end = timed('endTime', endsNextDay ? last.add({ days: 1 }).toString() : endDate, endTime, timezone);
  if (!isBefore(start, end)) throw problem('endTime', 'order');
  return { allDay: false, start, end };
}

/** What to enter to get these dates and times again, in the given timezone. */
export function eventWhenEntry(when: EventWhen, timeZone: string): EventWhenEntry {
  if (when.allDay) return { startDate: when.startDate, endDate: when.endDate, startTime: null, endTime: null };
  const [start, end] = [when.start, when.end].map(({ instant }) => toCalendarDateTime(fromDate(new Date(instant), timeZone)));
  const [first, last] = [toCalendarDate(start), toCalendarDate(end)];
  const [startTime, endTime] = [timeToClock(start), timeToClock(end)];
  const singleDay = endTime === midnight && last.compare(first.add({ days: 1 })) === 0;
  return { startDate: first.toString(), endDate: (singleDay ? first : last).toString(), startTime, endTime };
}

function timed(field: 'startTime' | 'endTime', date: string, time: string, timezone: string): Deadline {
  try {
    return createDeadline(date, time, timezone);
  } catch (error) {
    throw error instanceof DeadlineTimeError ? problem(field, error.reason) : error;
  }
}

function problem(field: EventWhenProblem['field'], reason: EventWhenProblem['reason']): EventWhenError {
  return new EventWhenError({ field, reason });
}

function isBefore(start: Deadline, end: Deadline): boolean {
  return Date.parse(start.instant) < Date.parse(end.instant);
}
