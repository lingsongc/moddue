// NUSMods import: reads a share link and fetches its modules' classes and final exams for the Handbook's semester, as a
// parsing draft that goes through the same review as an image. TA modules keep only the linked classes and get " (TA)".
// NUSMods' answers are untrusted and checked against the draft contract.
import { fromDate } from '@internationalized/date';
import * as v from 'valibot';
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { defaultExamEnd } from '../tasks/domain/examTimes';
import { createDeadline, type NewTask } from '../tasks/domain/task';
import { formatShortMonth } from '../../time/shortMonths';
import { nusmodsLessonTypes } from './classTypes';
import { clockToMinutes, lastMinute, minutesToClock } from '../../time/clockTime';
import { parsingDraftSchema, type ParsingDraft } from './parsingContract';

export type NusmodsFailure = 'not_a_link' | 'wrong_semester' | 'not_offered' | 'offline' | 'unavailable' | 'unreadable';
/** A module's final exam as NUSMods lists it: its date and times in Singapore, where NUS sits its exams. */
export type NusmodsExam = { code: string; date: string; startTime: string; endTime: string };
export const nusmodsTimezone = 'Asia/Singapore';
export type NusmodsOutcome = { ok: true; draft: ParsingDraft; exams: NusmodsExam[] } | { ok: false; failure: NusmodsFailure; module?: string };
type Handbook = { academicYear: string | null; academicPeriod: string | null };
type ExamTaskStore = { load(id: string): Promise<unknown>; save(task: NewTask): Promise<unknown> };

// One choice of classes for a lesson type: a class number, a lesson's place in the module's timetable, or a lesson's details.
type Pick =
  | { type: string; classNo: string }
  | { type: string; index: number }
  | { type: string; lesson: { classNo: string; day: string; startTime: string; endTime: string; venue: string } };
type LinkModule = { code: string; ta: boolean; picks: Pick[] };
export type NusmodsLink = { semester: number; modules: LinkModule[] };

const api = 'https://api.nusmods.com/v2';
const semesters: Record<string, number> = { 'sem-1': 1, 'sem-2': 2, 'st-i': 3, 'st-ii': 4 };
const periodSemesters: Record<string, number> = { 'semester-1': 1, 'semester-2': 2 };
const semesterNames = ['', 'Semester 1', 'Semester 2', 'Special Term I', 'Special Term II'];
const moduleCode = /^[A-Z]{2,4}\d{4}[A-Z]{0,3}$/;
const days: Record<string, ParsingDraft['modules'][number]['slots'][number]['weekday']> = {
  Monday: 'MON', Tuesday: 'TUE', Wednesday: 'WED', Thursday: 'THU', Friday: 'FRI', Saturday: 'SAT', Sunday: 'SUN',
};
const dayAbbreviations: Record<string, string> = { MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday' };

const lessonSchema = v.object({
  classNo: v.string(), lessonType: v.string(), day: v.string(), startTime: v.pipe(v.string(), v.regex(/^\d{4}$/)),
  endTime: v.pipe(v.string(), v.regex(/^\d{4}$/)), venue: v.optional(v.string(), ''), weeks: v.unknown(),
});
const moduleSchema = v.object({
  title: v.optional(v.string()),
  semesterData: v.array(v.object({
    semester: v.number(), timetable: v.optional(v.array(lessonSchema), []),
    examDate: v.optional(v.nullable(v.string())), examDuration: v.optional(v.nullable(v.number())),
  })),
});
type Lesson = v.InferOutput<typeof lessonSchema>;

export async function importNusmodsLink(text: string, handbook: Handbook, send: typeof fetch = fetch): Promise<NusmodsOutcome> {
  const link = readNusmodsLink(text);
  if (!link) return { ok: false, failure: 'not_a_link' };
  const startingYear = Number(/^\d{4}/.exec(handbook.academicYear ?? '')?.[0]);
  const semester = handbook.academicPeriod ? periodSemesters[handbook.academicPeriod] : undefined;
  if (!startingYear || semester === undefined) return { ok: false, failure: 'unreadable' };
  if (link.semester !== semester) return { ok: false, failure: 'wrong_semester' };

  const modules: ParsingDraft['modules'] = [];
  const exams: NusmodsExam[] = [];
  for (const item of link.modules) {
    let response: Response;
    try {
      response = await send(`${api}/${startingYear}-${startingYear + 1}/modules/${item.code}.json`);
    } catch {
      return { ok: false, failure: 'offline' };
    }
    if (response.status === 404) return { ok: false, failure: 'not_offered', module: item.code };
    if (!response.ok) return { ok: false, failure: 'unavailable' };
    const parsed = v.safeParse(moduleSchema, await response.json().catch(() => null));
    if (!parsed.success) return { ok: false, failure: 'unreadable' };
    const entry = parsed.output.semesterData.find(candidate => candidate.semester === semester);
    const timetable = entry?.timetable;
    if (!timetable) return { ok: false, failure: 'not_offered', module: item.code };
    const exam = item.ta ? null : examOf(item.code, entry);
    if (exam) exams.push(exam);
    modules.push({
      code: item.ta ? `${item.code} (TA)` : item.code,
      name: parsed.output.title?.trim() || null,
      slots: chosenLessons(timetable, item).map(toSlot),
    });
  }
  const draft = v.safeParse(parsingDraftSchema, { draftVersion: 1, modules });
  return draft.success ? { ok: true, draft: draft.output, exams } : { ok: false, failure: 'unreadable' };
}

// NUSMods gives an exam as a UTC instant and a length in minutes. A missing or unreadable length is two hours, and an exam
// never runs past the end of its day.
function examOf(code: string, entry: { examDate?: string | null; examDuration?: number | null } | undefined): NusmodsExam | null {
  const instant = entry?.examDate ? new Date(entry.examDate) : null;
  if (!instant || Number.isNaN(instant.getTime())) return null;
  const local = fromDate(instant, nusmodsTimezone);
  const startTime = minutesToClock(local.hour * 60 + local.minute);
  const duration = entry?.examDuration;
  const endTime = duration && Number.isInteger(duration) && duration > 0
    ? minutesToClock(Math.min(clockToMinutes(startTime) + duration, lastMinute)) : defaultExamEnd(startTime);
  return startTime < endTime ? { code, date: `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`, startTime, endTime } : null;
}

// The semester and each module's chosen classes from a share link such as
// https://nusmods.com/timetable/sem-1/share?CS2102=LEC:1,TUT:06&CS2100=TUT:(3,4)&ta=CS2100, or null if it isn't one.
export function readNusmodsLink(text: string): NusmodsLink | null {
  let url: URL;
  try { url = new URL(text.trim()); } catch { return null; }
  if (!/^(www\.)?nusmods\.com$/.test(url.hostname)) return null;
  const path = /^\/timetable\/([a-z0-9-]+)\/share\/?$/.exec(url.pathname);
  const semester = path ? semesters[path[1]] : undefined;
  if (semester === undefined) return null;

  const taList = url.searchParams.get('ta') ?? '';
  // Older links write a TA's classes inside the ta value, such as CS2100(TUT:2,TUT:3).
  const olderTa = new Map([...taList.matchAll(/([A-Z0-9]+)\(([^)]*)\)/g)].map(([, code, classes]) => [code, classes]));
  const taCodes = new Set(olderTa.size ? olderTa.keys() : taList.split(',').filter(Boolean));
  const modules: LinkModule[] = [];
  for (const [code, value] of url.searchParams) {
    if (code === 'ta' || code === 'hidden' || !moduleCode.test(code) || modules.some(item => item.code === code)) continue;
    const ta = taCodes.has(code);
    modules.push({ code, ta, picks: readPicks(olderTa.get(code) ?? value) });
  }
  return modules.length ? { semester, modules } : null;
}

// LEC:1,TUT:06 names class numbers; LAB:(1);LEC:(5) names lessons by their place in the timetable, and
// LEC:(1|MON|1830|2030|LT15|1_2_3) by their details.
function readPicks(value: string): Pick[] {
  if (!value.endsWith(')')) {
    return value.split(',').flatMap(part => {
      const [type, classNo] = part.split(':');
      return type && classNo ? [{ type, classNo }] : [];
    });
  }
  return value.split(';').flatMap(part => {
    const match = /^([A-Z0-9]+):\((.*)\)$/.exec(part);
    if (!match) return [];
    const [, type, items] = match;
    return items.split(',').flatMap((item): Pick[] => {
      if (/^\d+$/.test(item)) return [{ type, index: Number(item) }];
      const details = /^(.*)\|(MON|TUE|WED|THU|FRI|SAT|SUN)\|(\d{4})\|(\d{4})\|(.*)\|[0-9_-]+$/.exec(item);
      if (!details) return [];
      const [, classNo, day, startTime, endTime, venue] = details;
      return [{ type, lesson: { classNo, day: dayAbbreviations[day], startTime, endTime, venue } }];
    });
  });
}

// The lessons a module's picks name. Outside TA, choosing any lesson of a class takes the whole class, as NUSMods does.
function chosenLessons(timetable: Lesson[], { picks, ta }: LinkModule): Lesson[] {
  const chosen = new Set<Lesson>();
  for (const pick of picks) {
    const lessonType = nusmodsLessonTypes[pick.type];
    if (!lessonType) continue;
    const ofType = timetable.filter(lesson => lesson.lessonType === lessonType);
    const found = 'classNo' in pick
      ? ofType.filter(lesson => lesson.classNo === pick.classNo)
      : 'index' in pick
        ? [timetable[pick.index]].filter(lesson => lesson?.lessonType === lessonType)
        : ofType.filter(lesson => lesson.classNo === pick.lesson.classNo && lesson.day === pick.lesson.day
          && lesson.startTime === pick.lesson.startTime && lesson.endTime === pick.lesson.endTime && (lesson.venue ?? '') === pick.lesson.venue);
    const taken = ta || 'classNo' in pick || !found.length ? found : ofType.filter(lesson => lesson.classNo === found[0].classNo);
    taken.forEach(lesson => chosen.add(lesson));
  }
  return timetable.filter(lesson => chosen.has(lesson));
}

function toSlot(lesson: Lesson): ParsingDraft['modules'][number]['slots'][number] {
  const clock = (time: string) => `${time.slice(0, 2)}:${time.slice(2)}`;
  // NUSMods gives week numbers, or a date range for classes outside the usual weeks, which runs every week here.
  const weeks = Array.isArray(lesson.weeks) && lesson.weeks.length && lesson.weeks.every(week => Number.isInteger(week) && week >= 1)
    ? { kind: 'selected' as const, weeks: lesson.weeks as number[] }
    : null;
  return {
    weekday: days[lesson.day], startTime: clock(lesson.startTime), endTime: clock(lesson.endTime),
    location: lesson.venue?.trim() || null, sessionType: lesson.lessonType, classNumber: lesson.classNo || null, weekPattern: weeks,
  };
}

export const nusmodsFailureMessage = (failure: NusmodsFailure, module?: string, handbook?: Handbook): string => {
  const term = handbook ? `AY${handbook.academicYear} ${semesterNames[handbook.academicPeriod ? periodSemesters[handbook.academicPeriod] ?? 0 : 0]}`.trim() : 'this Handbook’s semester';
  return {
    not_a_link: 'This isn’t a NUSMods share link. In NUSMods, open your timetable, choose Share/Sync and copy the link.',
    wrong_semester: `This link is for a different semester. Share your ${term} timetable from NUSMods instead.`,
    not_offered: `NUSMods doesn’t list ${module ?? 'a module in this link'} for ${term}.`,
    offline: 'Couldn’t reach NUSMods. Check your connection and try again.',
    unavailable: 'NUSMods isn’t available right now. Try again later, or enter your timetable manually.',
    unreadable: 'Couldn’t read this timetable from NUSMods. Try again, or enter your timetable manually.',
  }[failure];
};

/** Saves each exam as an exam task in its module, skipping any already saved, edited or deleted. */
export async function saveNusmodsExams(exams: NusmodsExam[], modules: { record: ModuleRecord }[], tasks: ExamTaskStore): Promise<void> {
  for (const exam of exams) {
    const module = modules.find(({ record }) => record.code === exam.code)?.record;
    if (!module) continue;
    const id = `nusmods-exam-${module.id}`;
    if (await tasks.load(id)) continue;
    await tasks.save({
      id, title: `${exam.code} Final Exam`, moduleId: module.id, category: 'exam', status: 'pending',
      start: createDeadline(exam.date, exam.startTime, nusmodsTimezone), deadline: createDeadline(exam.date, exam.endTime, nusmodsTimezone),
    });
  }
}

/** One line of the import summary, such as "CS2040S · Fri, 27 Nov 2026, 13:00–15:00". */
export function examSummary(exam: NusmodsExam): string {
  const day = formatShortMonth(new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
    new Date(`${exam.date}T00:00:00Z`));
  return `${exam.code} · ${day}, ${exam.startTime}–${exam.endTime}`;
}
