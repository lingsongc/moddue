// An event's automatic status, the days it covers and its date text, all in the viewer's timezone.
import { fromDate, parseDate, toCalendarDate, toTime, type CalendarDate } from '@internationalized/date';
import { timeToClock } from '../../time/clockTime';
import { endingDay } from '../../time/endingDay';
import { shortMonths } from '../../time/shortMonths';
import type { EventWhen } from './domain/event';

export type EventStatus = 'upcoming' | 'ongoing' | 'ended';
export const eventStatusLabels: Record<EventStatus, string> = { upcoming: 'Upcoming', ongoing: 'Ongoing', ended: 'Ended' };

/** The whole date and time, or a short form for a list row or a day view, where the date is already shown. */
export type EventTextFormat = 'full' | 'row' | 'day';

export function eventStatus(when: EventWhen, now: Date, timeZone: string): EventStatus {
  if (now.getTime() < eventStart(when, timeZone)) return 'upcoming';
  const end = when.allDay ? parseDate(when.endDate).add({ days: 1 }).toDate(timeZone) : new Date(when.end.instant);
  return now < end ? 'ongoing' : 'ended';
}

export function eventStart(when: EventWhen, timeZone: string): number {
  return when.allDay ? parseDate(when.startDate).toDate(timeZone).getTime() : Date.parse(when.start.instant);
}

export function eventDays(when: EventWhen, timeZone: string): { first: CalendarDate; last: CalendarDate } {
  if (when.allDay) return { first: parseDate(when.startDate), last: parseDate(when.endDate) };
  return { first: toCalendarDate(fromDate(new Date(when.start.instant), timeZone)), last: endingDay(new Date(when.end.instant), timeZone) };
}

export function eventRangeText(when: EventWhen, { now, timeZone }: { now: Date; timeZone: string }): string {
  const { first, last } = eventDays(when, timeZone);
  const thisYear = fromDate(now, timeZone).year;
  const withYear = first.year !== thisYear || last.year !== thisYear;
  const sameDay = first.compare(last) === 0;
  if (when.allDay) {
    const end = dateText(last, withYear);
    if (sameDay) return end;
    if (first.year !== last.year) return `${dateText(first, true)} - ${end}`;
    return `${first.month === last.month ? first.day : dateText(first, false)} - ${end}`;
  }
  const start = startClock(when, timeZone), end = endClock(when, timeZone);
  return sameDay ? `${dateText(first, withYear)}, ${start} - ${end}`
    : `${dateText(first, withYear)}, ${start} - ${dateText(last, withYear)}, ${end}`;
}

export function eventShortText(when: EventWhen, format: 'row' | 'day', timeZone: string): string {
  const { first, last } = eventDays(when, timeZone);
  const day = (date: CalendarDate) => String(date.day).padStart(2, '0');
  const dated = (date: CalendarDate) => `${day(date)} ${shortMonths[date.month - 1]}`;
  if (first.compare(last) !== 0) {
    const sameMonth = first.year === last.year && first.month === last.month;
    return `${sameMonth ? day(first) : dated(first)} - ${dated(last)}`;
  }
  if (when.allDay) return format === 'day' ? 'All day' : dated(first);
  const start = startClock(when, timeZone);
  return format === 'day' ? `${start} - ${endClock(when, timeZone)}` : `${dated(first)}, ${start}`;
}

export function startClock(when: EventWhen & { allDay: false }, timeZone: string): string {
  return clock(when.start.instant, timeZone);
}

// The end's day is the one before midnight, so midnight is written as that day's 24:00.
function endClock(when: EventWhen & { allDay: false }, timeZone: string): string {
  const time = clock(when.end.instant, timeZone);
  return time === '00:00' ? '24:00' : time;
}

function clock(instant: string, timeZone: string): string {
  return timeToClock(toTime(fromDate(new Date(instant), timeZone)));
}

function dateText(date: CalendarDate, withYear: boolean): string {
  return `${date.day} ${shortMonths[date.month - 1]}${withYear ? ` ${date.year}` : ''}`;
}
