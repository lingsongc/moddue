// Looks up an NUS semester's Week 1 Monday in NUSMods' published academic calendar, to prefill a new Handbook's dates.
// The answer is untrusted and any failure (offline, missing year, unreadable data) returns null, so the caller keeps
// its own calculation.
import { CalendarDate, getDayOfWeek } from '@internationalized/date';
import * as v from 'valibot';
import type { CalendarAnchors, CalendarEstimateInput } from './calendarEstimate';

const source = 'https://raw.githubusercontent.com/nusmodifications/nusmods/master/packages/nusmods-academic-calendar/academic-calendar.json';
const timeoutMs = 4000;

const dateTuple = v.tuple([v.pipe(v.number(), v.integer()), v.pipe(v.number(), v.integer()), v.pipe(v.number(), v.integer())]);
const calendarSchema = v.record(v.string(), v.record(v.string(), v.object({ start: dateTuple })));

/** The Week 1 Monday of an NUS semester, and of the semester after it when NUSMods lists that one; null for anything else. */
export async function nusmodsAnchors({ level, school, period, startingYear }: CalendarEstimateInput, send: typeof fetch = fetch): Promise<CalendarAnchors | null> {
  const semester = period === 'semester-1' ? 1 : period === 'semester-2' ? 2 : null;
  if (level !== 'university' || school !== 'nus' || !semester || !Number.isInteger(startingYear)) return null;
  try {
    const response = await send(source, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const parsed = v.safeParse(calendarSchema, await response.json());
    if (!parsed.success) return null;
    const week1 = mondayAt(parsed.output, startingYear, semester);
    if (!week1) return null;
    const nextWeek1 = semester === 1 ? mondayAt(parsed.output, startingYear, 2) : mondayAt(parsed.output, startingYear + 1, 1);
    return nextWeek1 ? { week1, nextWeek1 } : { week1 };
  } catch {
    return null;
  }
}

function mondayAt(calendar: v.InferOutput<typeof calendarSchema>, startingYear: number, semester: number): CalendarDate | null {
  const start = calendar[`${startingYear}/${startingYear + 1}`]?.[String(semester)]?.start;
  if (!start) return null;
  try {
    const date = new CalendarDate(start[0], start[1], start[2]);
    return getDayOfWeek(date, 'en-US') === 1 ? date : null;
  } catch {
    return null;
  }
}
