// The Handbook's teaching period as Monday-to-Sunday weeks: each is a numbered teaching week or an unnumbered recess,
// reading, exam or holiday week, and decides which weekly classes run in it and which week the timetable opens on.
import { CalendarDate, parseDate } from '@internationalized/date';
import type { HandbookRecord } from '../academic/domain/academicRecords';
import type { WeekPattern } from './timetableDraft';

type SpecialKind = HandbookRecord['specialWeeks'][number]['kind'];
export type WeekKind = 'teaching' | 'recess' | 'reading' | 'exam' | 'holiday' | 'vacation';
export type AcademicWeek = { kind: WeekKind; number: number | null; special: SpecialKind | null; start: string; end: string };
type HandbookCalendar = Pick<HandbookRecord, 'teachingPeriod' | 'specialWeeks'> & Partial<Pick<HandbookRecord, 'startDate' | 'endDate'>>;

const kinds: Record<SpecialKind, WeekKind> = {
  recess: 'recess', reading: 'reading', finals: 'exam',
  'march-holidays': 'holiday', 'june-holidays': 'holiday', 'september-holidays': 'holiday',
};
const holidayNames: Partial<Record<SpecialKind, string>> = {
  'march-holidays': 'March holidays', 'june-holidays': 'June holidays', 'september-holidays': 'September holidays',
};
const kindNames: Record<Exclude<WeekKind, 'teaching' | 'holiday'>, string> = { recess: 'Recess', reading: 'Reading', exam: 'Exam', vacation: 'Vacation' };

// A week takes the kind that covers most of its days, so exams starting on a Saturday stay inside the Reading week
// before them. Only teaching weeks take a number. The weeks run across the whole Handbook period, so the days before
// and after the teaching period make vacation weeks.
export function academicWeeks({ teachingPeriod, specialWeeks, startDate, endDate }: HandbookCalendar): AcademicWeek[] {
  if (!teachingPeriod) return [];
  const first = startDate && startDate < teachingPeriod.start ? startDate : teachingPeriod.start;
  const last = parseDate(endDate && endDate > teachingPeriod.end ? endDate : teachingPeriod.end);
  const weeks: AcademicWeek[] = [];
  let teachingNumber = 0;
  for (let monday = mondayOf(parseDate(first)); monday.compare(last) <= 0; monday = monday.add({ weeks: 1 })) {
    const sunday = monday.add({ days: 6 });
    const days = Array.from({ length: 7 }, (_, index) => monday.add({ days: index }).toString());
    const counts = new Map<SpecialKind | 'vacation' | null, number>();
    for (const day of days) {
      const inTeaching = teachingPeriod.start <= day && day <= teachingPeriod.end;
      const special = specialWeeks.find(week => week.start <= day && day <= week.end)?.kind ?? (inTeaching ? null : 'vacation');
      counts.set(special, (counts.get(special) ?? 0) + 1);
    }
    const [label] = [...counts].sort(([a, countA], [b, countB]) => countB - countA || Number(b !== null) - Number(a !== null))[0];
    const special = label === 'vacation' ? null : label;
    const kind = label === 'vacation' ? 'vacation' : special ? kinds[special] : 'teaching';
    weeks.push({ kind, number: kind === 'teaching' ? ++teachingNumber : null, special, start: monday.toString(), end: sunday.toString() });
  }
  return weeks;
}

// "Week 3", "Recess", "Exam" or "March holidays".
export function weekLabel(week: AcademicWeek): string {
  if (week.kind === 'teaching') return `Week ${week.number}`;
  if (week.kind === 'holiday') return (week.special && holidayNames[week.special]) ?? 'Holiday';
  return kindNames[week.kind];
}

// The short code on the Today button: W3, RC (recess), RW (reading week), EX (exams), HO (a school holiday) or V (vacation).
export function weekCode(week: AcademicWeek): string {
  return { teaching: `W${week.number}`, recess: 'RC', reading: 'RW', exam: 'EX', holiday: 'HO', vacation: 'V' }[week.kind];
}

// How many week numbers a class can choose from: the Handbook's teaching weeks, or 13 when it has no dates.
export function teachingWeekCount(calendar: HandbookCalendar): number {
  return academicWeeks(calendar).filter(week => week.kind === 'teaching').length || 13;
}

// The index of the week containing a date (YYYY-MM-DD), or -1 when it falls outside the weeks.
export function weekIndexOn(weeks: AcademicWeek[], date: string): number {
  return weeks.findIndex(week => week.start <= date && date <= week.end);
}

// Whether a weekly class runs in a week. Classes run only in teaching weeks; without a stored pattern, in all of them.
export function runsInWeek(pattern: WeekPattern | null | undefined, week: AcademicWeek): boolean {
  if (week.kind !== 'teaching' || week.number === null) return false;
  if (!pattern || pattern.kind === 'all') return true;
  if (pattern.kind === 'selected') return pattern.weeks.includes(week.number);
  return pattern.kind === 'odd' ? week.number % 2 === 1 : week.number % 2 === 0;
}

// The week the timetable opens on: the one containing today; before the first week the first, and after the last week
// the last. The arrows step between weeks without passing either end.
export function initialWeekIndex(weeks: AcademicWeek[], today: string): number {
  const index = weekIndexOn(weeks, today);
  if (index !== -1) return index;
  return weeks.length && today > weeks[weeks.length - 1].end ? weeks.length - 1 : 0;
}

export function stepWeek(index: number, delta: number, length: number): number {
  return Math.min(Math.max(index + delta, 0), Math.max(length - 1, 0));
}

function mondayOf(date: CalendarDate): CalendarDate {
  const weekday = date.toDate('UTC').getUTCDay();
  return date.subtract({ days: (weekday + 6) % 7 });
}
