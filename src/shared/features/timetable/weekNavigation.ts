// Which week the timetable opens on and how the arrows move between weeks.
import { weekIndexOn, type AcademicWeek } from './academicWeeks';

// The week containing today; before the first week the first, and after the last week the last.
export function initialWeekIndex(weeks: AcademicWeek[], today: string): number {
  const index = weekIndexOn(weeks, today);
  if (index !== -1) return index;
  return weeks.length && today > weeks[weeks.length - 1].end ? weeks.length - 1 : 0;
}

export function stepWeek(index: number, delta: number, length: number): number {
  return Math.min(Math.max(index + delta, 0), Math.max(length - 1, 0));
}
