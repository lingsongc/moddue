// What the event form's date and time fields hold: the entry to save, or the first problem to show.
import { clockChangeErrors, earliestYear } from '../tasks/domain/task';
import type { EventWhenEntry, EventWhenProblem } from './domain/event';

export type EventField = EventWhenProblem['field'];
export type EventProblem = { field: EventField; reason: EventWhenProblem['reason'] | 'incomplete' };
type EventFieldValues = {
  /** The first field that is only partly typed. */
  unfinished?: EventField;
  dates: { start: string; end: string } | null;
  hasTimes: boolean;
  startTime: string | null;
  endTime: string | null;
};

const problemText: Record<EventField, Partial<Record<EventProblem['reason'], string>>> = {
  dates: {
    required: 'Choose the event dates.',
    incomplete: 'Finish the start and end dates.',
    invalid: `Enter dates from ${earliestYear} onwards.`,
    order: 'The end date must be on or after the start date.',
  },
  startTime: { incomplete: 'Finish the start time.', required: 'Enter a start time.', ...clockChangeErrors },
  endTime: { incomplete: 'Finish the end time.', required: 'Enter an end time.', order: 'The end must be after the start.', ...clockChangeErrors },
};

export function eventProblemText({ field, reason }: EventProblem): string | undefined {
  return problemText[field][reason];
}

export function readEventEntry({ unfinished, dates, hasTimes, startTime, endTime }: EventFieldValues): { entry: EventWhenEntry } | { problem: EventProblem } {
  if (unfinished) return { problem: { field: unfinished, reason: 'incomplete' } };
  if (!dates) return { problem: { field: 'dates', reason: 'required' } };
  if (hasTimes && !startTime) return { problem: { field: 'startTime', reason: 'required' } };
  if (hasTimes && !endTime) return { problem: { field: 'endTime', reason: 'required' } };
  return { entry: { startDate: dates.start, endDate: dates.end, startTime: hasTimes ? startTime : null, endTime: hasTimes ? endTime : null } };
}
