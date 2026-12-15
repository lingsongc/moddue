// Reads a "YYYY-MM-DD" date, rejecting malformed text and impossible dates such as 2026-02-30.
import { parseDate, type CalendarDate } from '@internationalized/date';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseRealDate(value: string): CalendarDate | null {
  if (!datePattern.test(value)) return null;
  try {
    const date = parseDate(value);
    // parseDate throws on impossible days, but accepts year 0000 and reads it as a different year.
    return date.toString() === value ? date : null;
  } catch {
    return null;
  }
}
