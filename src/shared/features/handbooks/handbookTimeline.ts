// A Handbook's period as a line: where teaching, each special week and today fall, as shares of it from 0 to 1.
import { parseDate, type CalendarDate } from '@internationalized/date';
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { schoolOf, specialWeekName } from './schools';

export type TimelinePart = { kind: 'teaching' | 'special'; label: string; from: number; to: number };
export type HandbookTimeline = { parts: TimelinePart[]; today: number | null };

export function handbookTimeline(handbook: HandbookRecord, today: CalendarDate): HandbookTimeline | null {
  if (!handbook.startDate || !handbook.endDate) return null;
  const start = parseDate(handbook.startDate);
  const days = parseDate(handbook.endDate).compare(start) + 1;
  if (days < 1) return null;
  const share = (day: number) => Math.max(0, Math.min(1, day / days));
  const part = (kind: TimelinePart['kind'], label: string, range: { start: string; end: string }): TimelinePart =>
    ({ kind, label, from: share(parseDate(range.start).compare(start)), to: share(parseDate(range.end).compare(start) + 1) });
  const school = schoolOf(handbook.educationLevel, handbook.institution);
  const parts = [
    ...handbook.teachingPeriod ? [part('teaching', 'Teaching', handbook.teachingPeriod)] : [],
    ...handbook.specialWeeks.map(week => part('special', specialWeekName(week.kind, school), week)),
  ];
  const day = today.compare(start);
  // Today sits in the middle of its day.
  return { parts: parts.filter(({ from, to }) => to > from), today: day >= 0 && day < days ? share(day + .5) : null };
}
