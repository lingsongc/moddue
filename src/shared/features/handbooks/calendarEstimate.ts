// Estimates a new Handbook's dates: its full period, its teaching period (Week 1 to the last day of finals) and its
// special weeks, from the education level, school, academic period and starting year, using the calendars in schools.ts.
import type { CalendarDate } from '@internationalized/date';
import type { EducationLevel } from './educationLevels';
import { schoolFor, schoolYear, type AcademicPeriod, type CalendarSegment, type SchoolId, type SpecialWeekKind } from './schools';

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

/** Week 1 Mondays from a published calendar that replace the calculated ones: this period's, and the following period's. */
export type CalendarAnchors = { week1?: CalendarDate; nextWeek1?: CalendarDate };

export function estimateCalendar({ level, school, period, startingYear }: CalendarEstimateInput, anchors: CalendarAnchors = {}): CalendarEstimate {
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
  const week1 = anchors.week1 ?? rule.week1(startingYear);
  const nextWeek1 = anchors.nextWeek1 ?? next.rule.week1(next.year);
  return {
    handbook: {
      start: handbookStart(week1, index === 0).toString(),
      end: handbookStart(nextWeek1, next.rule === cycle[0]).subtract({ days: 1 }).toString(),
    },
    ...layOut(week1, rule.layout),
  };
}

// The first period of an academic year starts with its orientation week, which is vacation before Week 1.
function handbookStart(week1: CalendarDate, opensYear: boolean): CalendarDate {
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
