// Reads a "YYYY-MM-DD" date, rejecting malformed text and impossible dates such as 2026-02-30.
import { parseDate, type CalendarDate } from '@internationalized/date';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseRealDate(value: string): CalendarDate | null {
  if (!datePattern.test(value)) return null;
  try {
    const date = parseDate(value);
    // parseDate constrains out-of-range days into the month instead of rejecting them.
    return date.toString() === value ? date : null;
  } catch {
    return null;
  }
}
