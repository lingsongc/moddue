// How a saved Handbook is described on the Handbooks page: the context line on its card (school and year of study), the
// summary line under its details title, short date ranges, and the dates its details list, using each school's own
// period and special-week names.
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { educationLevels } from './educationLevels';
import { academicPeriodsFor, schoolFor, specialWeekName, type SchoolId } from './schools';

export type HandbookDate = { label: string; range: string };

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The year is written once and a repeated month is dropped: "19 - 27 Sep 2026", "21 Nov - 5 Dec 2026".
export function formatRange(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  const [from, to] = [parts(start), parts(end)];
  const last = `${to.day} ${to.month} ${to.year}`;
  if (from.year !== to.year) return `${from.day} ${from.month} ${from.year} - ${last}`;
  if (from.month !== to.month) return `${from.day} ${from.month} - ${last}`;
  return `${from.day} - ${last}`;
}

export function handbookContext(handbook: HandbookRecord): string {
  const { educationLevel: level, studyYear } = handbook;
  if (level === 'secondary') return `Secondary ${studyYear}`;
  if (level === 'jc') return `JC ${studyYear}`;
  return `${schoolLabel(handbook)} · Year ${studyYear}`;
}

export function handbookSummary(handbook: HandbookRecord): string {
  const { educationLevel: level, studyYear } = handbook;
  if (level === 'secondary' || level === 'jc') return [handbookContext(handbook), handbook.academicYear].filter(Boolean).join(' · ');
  const period = academicPeriodsFor(school(handbook)).find(item => item.id === handbook.academicPeriod)?.label;
  return [schoolLabel(handbook), period, `Year ${studyYear}`].filter(Boolean).join(' · ');
}

export function handbookDates(handbook: HandbookRecord): HandbookDate[] {
  const dates: { label: string; range: string | null }[] = [
    { label: 'Handbook', range: formatRange(handbook.startDate, handbook.endDate) },
    { label: 'Teaching', range: formatRange(handbook.teachingPeriod?.start ?? null, handbook.teachingPeriod?.end ?? null) },
    ...handbook.specialWeeks.map(week => ({ label: specialWeekName(week.kind, school(handbook)), range: formatRange(week.start, week.end) })),
  ];
  return dates.filter((date): date is HandbookDate => date.range !== null);
}

function parts(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month: months[month - 1], day };
}

function school(handbook: HandbookRecord) {
  return schoolFor(handbook.educationLevel, (handbook.institution ?? 'others') as SchoolId);
}

// The school's short name, or the level's name for Others.
function schoolLabel(handbook: HandbookRecord): string {
  const named = handbook.institution ? schoolFor(handbook.educationLevel, handbook.institution as SchoolId) : undefined;
  return named?.label ?? educationLevels.find(item => item.id === handbook.educationLevel)!.label;
}
