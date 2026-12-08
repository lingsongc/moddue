// The dates Handbook setup confirms (Handbook period, teaching period and special weeks) and the checks that report each
// problem on its own field before saving, matching the Handbook record's rules.
import type { CalendarEstimate } from './calendarEstimate';
import type { SpecialWeekKind } from './schools';

export type SetupWeek = { kind: SpecialWeekKind; label: string; start: string; end: string };
export type SetupDates = { handbook: [string, string]; teaching: [string, string]; specialWeeks: SetupWeek[] };
export type PeriodProblems = { handbook?: string; teaching?: string };
export type WeekProblems = Partial<Record<SpecialWeekKind, string>>;

export function setupDatesFrom(estimate: CalendarEstimate, label: (kind: SpecialWeekKind) => string): SetupDates {
  return {
    handbook: [estimate.handbook.start, estimate.handbook.end],
    teaching: [estimate.teaching.start, estimate.teaching.end],
    specialWeeks: estimate.specialWeeks.map(week => ({ ...week, label: label(week.kind) })),
  };
}

export function periodProblems({ handbook, teaching }: SetupDates): PeriodProblems {
  const problems: PeriodProblems = {};
  if (!handbook[0] || !handbook[1]) problems.handbook = 'Enter the Handbook period’s start and end dates.';
  else if (handbook[1] < handbook[0]) problems.handbook = 'The Handbook period must end after it starts.';
  if (!teaching[0] || !teaching[1]) problems.teaching = 'Enter the teaching period’s start and end dates.';
  else if (teaching[1] < teaching[0]) problems.teaching = 'The teaching period must end after it starts.';
  else if (!problems.handbook && (teaching[0] < handbook[0] || handbook[1] < teaching[1])) {
    problems.teaching = 'The teaching period must fall within the Handbook period.';
  }
  return problems;
}

export function weekProblems({ teaching, specialWeeks }: SetupDates): WeekProblems {
  const problems: WeekProblems = {};
  const weeks = sortedWeeks(specialWeeks);
  weeks.forEach((week, index) => {
    if (!week.start || !week.end) problems[week.kind] = `Enter the ${week.label} dates.`;
    else if (week.start < teaching[0] || teaching[1] < week.end) problems[week.kind] = 'Special weeks must fall within the teaching period.';
    else if (index > 0 && week.start <= weeks[index - 1].end) problems[week.kind] = `This overlaps ${weeks[index - 1].label}.`;
  });
  return problems;
}

// Special weeks in date order, as the Handbook record stores them.
export function sortedWeeks(weeks: SetupWeek[]): SetupWeek[] {
  return [...weeks].sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0);
}
