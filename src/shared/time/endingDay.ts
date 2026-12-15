// The calendar day something ending at an instant belongs to: midnight counts as the end of the day before.
import { fromDate, toCalendarDate, type CalendarDate } from '@internationalized/date';

export function endingDay(instant: Date, timeZone: string): CalendarDate {
  return toCalendarDate(fromDate(new Date(instant.getTime() - 1), timeZone));
}
