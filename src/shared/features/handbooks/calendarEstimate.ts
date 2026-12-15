// Estimates a new Handbook's dates: its full period, its teaching period (Week 1 to the last day of finals) and its
// special weeks, from the education level, school, academic period and starting year, using the calendars in schools.ts.
import type { CalendarDate } from '@internationalized/date';
import type { EducationLevel } from './educationLevels';
import { schoolFor, schoolYear, type AcademicPeriod, type CalendarSegment, type PeriodRule, type SchoolId, type SpecialWeekKind } from './schools';

type DateRange = { start: string; end: string };
export type CalendarEstimate = {
  handbook: DateRange;
  teaching: DateRange;
  specialWeeks: (DateRange & { kind: SpecialWeekKind })[];
};
export type CalendarEstimateInput = {
  level: EducationLevel;
  school: SchoolId;
  period: AcademicPeriod | null;
  startingYear: number;
};

export function estimateCalendar({ level, school, period, startingYear }: CalendarEstimateInput): CalendarEstimate {
  if (level === 'secondary' || level === 'jc') {
    return {
      handbook: { start: `${startingYear}-01-01`, end: `${startingYear}-12-31` },
      ...layOut(schoolYear.week1(startingYear), schoolYear.layout),
    };
  }
  const cycle = schoolFor(level, school)?.cycles.find(rules => rules.some(rule => rule.id === period));
  if (!cycle) throw new Error(`No calendar for ${level} ${school} ${period}`);
  const index = cycle.findIndex(rule => rule.id === period);
  const rule = cycle[index];
  const next = index + 1 < cycle.length ? { rule: cycle[index + 1], year: startingYear } : { rule: cycle[0], year: startingYear + 1 };
  return {
    handbook: {
      start: handbookStart(rule, index === 0, startingYear).toString(),
      end: handbookStart(next.rule, next.rule === cycle[0], next.year).subtract({ days: 1 }).toString(),
    },
    ...layOut(rule.week1(startingYear), rule.layout),
  };
}

// The first period of an academic year starts with its orientation week, which is vacation before Week 1.
function handbookStart(rule: PeriodRule, opensYear: boolean, startingYear: number): CalendarDate {
  const week1 = rule.week1(startingYear);
  return opensYear ? week1.subtract({ weeks: 1 }) : week1;
}

function layOut(week1: CalendarDate, layout: CalendarSegment[]): Pick<CalendarEstimate, 'teaching' | 'specialWeeks'> {
  const specialWeeks: CalendarEstimate['specialWeeks'] = [];
  let start = week1;
  let lastDay = week1;
  for (const segment of layout) {
    const end = start.add({ days: segment.weeks * 7 - 1 });
    lastDay = end;
    if (segment.kind) {
      lastDay = end.add({ days: segment.endShift ?? 0 });
      specialWeeks.push({ kind: segment.kind, start: start.add({ days: segment.startShift ?? 0 }).toString(), end: lastDay.toString() });
    }
    start = end.add({ days: 1 });
  }
  return { teaching: { start: week1.toString(), end: lastDay.toString() }, specialWeeks };
}
