// Schools and calendars offered by Handbook setup: Singapore's six autonomous universities and five polytechnics, each
// level with Others, and the four-term school year for secondary school and JC. For each school, the academic periods
// it uses under its own names, calendar estimates and education-level wording shared by both app views.
import { CalendarDate } from '@internationalized/date';
import { createContext, createElement, useContext, type ReactNode } from 'react';
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { academicRepository } from '../academic/data-access/academicStore';
import { useAcademicQuery } from '../academic/useAcademicQuery';
import type { EducationLevel } from './educationLevels';

export type AcademicPeriod = NonNullable<HandbookRecord['academicPeriod']>;
export type InstitutionLevel = Extract<EducationLevel, 'university' | 'polytechnic'>;
export type SchoolId = 'nus' | 'ntu' | 'smu' | 'sutd' | 'sit' | 'suss' | 'sp' | 'np' | 'tp' | 'nyp' | 'rp' | 'others';
export type SpecialWeekKind = 'recess' | 'reading' | 'finals' | 'march-holidays' | 'june-holidays' | 'september-holidays';
// Whole weeks counted on from Week 1. A special week's start and end can shift by a few days to match the school's own
// boundaries, such as NUS exams starting on a Saturday.
export type CalendarSegment = { weeks: number; kind?: SpecialWeekKind; startShift?: number; endShift?: number };
// One academic period: its name and how its Week 1 follows from the academic year's starting year.
export type PeriodRule = { id: AcademicPeriod; label: string; week1: (startingYear: number) => CalendarDate; layout: CalendarSegment[] };
// The periods of one academic year in order. The first has an orientation week before Week 1, and the last is followed
// by the first period of the next academic year.
export type PeriodCycle = PeriodRule[];
export type School = { id: SchoolId; label: string; cycles: PeriodCycle[]; weekNames?: Partial<Record<SpecialWeekKind, string>> };

const EducationContext = createContext<EducationLevel | null>(null);

export const academicPeriods: { id: AcademicPeriod; label: string }[] = [
  { id: 'semester-1', label: 'Semester 1' },
  { id: 'semester-2', label: 'Semester 2' },
  { id: 'trimester-1', label: 'Trimester 1' },
  { id: 'trimester-2', label: 'Trimester 2' },
  { id: 'trimester-3', label: 'Trimester 3' },
];

const nusLayout: CalendarSegment[] = [
  { weeks: 6 }, { weeks: 1, kind: 'recess', startShift: -2 }, { weeks: 7 },
  { weeks: 1, kind: 'reading', startShift: -2, endShift: -2 }, { weeks: 2, kind: 'finals', startShift: -2, endShift: -1 },
];
const ntuLayout: CalendarSegment[] = [{ weeks: 7 }, { weeks: 1, kind: 'recess' }, { weeks: 6 }, { weeks: 1, kind: 'reading' }, { weeks: 2, kind: 'finals' }];
const smuLayout: CalendarSegment[] = [{ weeks: 7 }, { weeks: 1, kind: 'recess' }, { weeks: 6 }, { weeks: 2, kind: 'finals' }];
// Finals take Wednesday to Saturday of teaching week 14.
const sutdLayout: CalendarSegment[] = [
  { weeks: 6 }, { weeks: 1, kind: 'recess', startShift: -1 }, { weeks: 6 }, { weeks: 1, kind: 'finals', startShift: 2, endShift: -1 },
];
const sitLayout: CalendarSegment[] = [{ weeks: 6 }, { weeks: 1, kind: 'recess' }, { weeks: 6 }, { weeks: 2, kind: 'finals' }];
// The self-revision week is stored as reading.
const sussLayout: CalendarSegment[] = [{ weeks: 12 }, { weeks: 1, kind: 'reading' }, { weeks: 2, kind: 'finals' }];
const generalSemesterLayout: CalendarSegment[] = [{ weeks: 6 }, { weeks: 1, kind: 'recess' }, { weeks: 7 }, { weeks: 1, kind: 'reading' }, { weeks: 2, kind: 'finals' }];

// Polytechnic semesters place their mid-semester break over the June and December school holidays, so the two semesters
// split their teaching weeks differently. Each pair is Semester 1, then Semester 2.
const nypLayouts: [CalendarSegment[], CalendarSegment[]] = [
  [{ weeks: 8 }, { weeks: 2, kind: 'recess' }, { weeks: 7 }, { weeks: 3, kind: 'finals' }],
  [{ weeks: 9 }, { weeks: 2, kind: 'recess' }, { weeks: 6 }, { weeks: 3, kind: 'finals' }],
];
// Examinations end on a Friday.
const tpLayouts: [CalendarSegment[], CalendarSegment[]] = [
  [{ weeks: 8 }, { weeks: 2, kind: 'recess' }, { weeks: 8 }, { weeks: 2, kind: 'finals', endShift: -2 }],
  [{ weeks: 8 }, { weeks: 3, kind: 'recess' }, { weeks: 7 }, { weeks: 2, kind: 'finals', endShift: -2 }],
];
// Classes end on a Friday, so the break starts on the Saturday and examinations end on a Friday.
const spLayouts: [CalendarSegment[], CalendarSegment[]] = [
  [{ weeks: 7 }, { weeks: 3, kind: 'recess', startShift: -2 }, { weeks: 8 }, { weeks: 2, kind: 'finals', endShift: -2 }],
  [{ weeks: 8 }, { weeks: 3, kind: 'recess', startShift: -2 }, { weeks: 7 }, { weeks: 2, kind: 'finals', endShift: -2 }],
];
const npLayouts: [CalendarSegment[], CalendarSegment[]] = [
  [{ weeks: 7 }, { weeks: 3, kind: 'recess' }, { weeks: 8 }, { weeks: 2, kind: 'finals' }],
  [{ weeks: 8 }, { weeks: 3, kind: 'recess' }, { weeks: 7 }, { weeks: 2, kind: 'finals' }],
];
// Each teaching block ends with a flexible learning week, kept as teaching. Final assessments end on a Tuesday.
const rpLayouts: [CalendarSegment[], CalendarSegment[]] = [
  [{ weeks: 8 }, { weeks: 2, kind: 'recess' }, { weeks: 7 }, { weeks: 2, kind: 'finals', endShift: 2 }],
  [{ weeks: 8 }, { weeks: 3, kind: 'recess' }, { weeks: 7 }, { weeks: 2, kind: 'finals', endShift: 2 }],
];

const semesterCycle = (layout: CalendarSegment[], firstMonday: number, gapWeeks: number, labels = ['Semester 1', 'Semester 2']): PeriodCycle => [
  { id: 'semester-1', label: labels[0], week1: year => nthMonday(year, 8, firstMonday), layout },
  { id: 'semester-2', label: labels[1], week1: year => nthMonday(year, 8, firstMonday).add({ weeks: gapWeeks }), layout },
];
const trimesterCycle: PeriodCycle = [
  { id: 'trimester-1', label: 'Trimester 1', week1: year => mondayOfWeek(new CalendarDate(year, 9, 1)), layout: sitLayout },
  { id: 'trimester-2', label: 'Trimester 2', week1: year => mondayOfWeek(new CalendarDate(year, 9, 1)).add({ weeks: 18 }), layout: sitLayout },
  { id: 'trimester-3', label: 'Trimester 3', week1: year => mondayOfWeek(new CalendarDate(year, 9, 1)).add({ weeks: 35 }), layout: sitLayout },
];
// Every polytechnic starts Semester 1 on the third Monday of April and Semester 2 26 weeks later.
const polytechnicCycle = ([first, second]: [CalendarSegment[], CalendarSegment[]], labels = ['Semester 1', 'Semester 2']): PeriodCycle => [
  { id: 'semester-1', label: labels[0], week1: year => nthMonday(year, 4, 3), layout: first },
  { id: 'semester-2', label: labels[1], week1: year => nthMonday(year, 4, 3).add({ weeks: 26 }), layout: second },
];

const specialWeekNames: Record<SpecialWeekKind, string> = {
  recess: 'Recess', reading: 'Reading', finals: 'Finals',
  'march-holidays': 'March Holidays', 'june-holidays': 'June Holidays', 'september-holidays': 'September Holidays',
};

export const schools: Record<InstitutionLevel, School[]> = {
  university: [
    { id: 'nus', label: 'NUS', cycles: [semesterCycle(nusLayout, 2, 22)] },
    { id: 'ntu', label: 'NTU', cycles: [semesterCycle(ntuLayout, 2, 22)], weekNames: { reading: 'Revision' } },
    { id: 'smu', label: 'SMU', cycles: [semesterCycle(smuLayout, 3, 21, ['Term 1', 'Term 2'])] },
    { id: 'sutd', label: 'SUTD', cycles: [[
      { id: 'trimester-3', label: 'Trimester 3', week1: year => nthMonday(year, 9, 2), layout: sutdLayout },
      { id: 'trimester-1', label: 'Trimester 1', week1: year => nthMonday(year + 1, 1, 4), layout: sutdLayout },
      { id: 'trimester-2', label: 'Trimester 2', week1: year => nthMonday(year + 1, 1, 4).add({ weeks: 16 }), layout: sutdLayout },
    ]] },
    { id: 'sit', label: 'SIT', cycles: [trimesterCycle] },
    { id: 'suss', label: 'SUSS', cycles: [[
      { id: 'semester-1', label: 'July Semester', week1: year => nthMonday(year, 8, 2), layout: sussLayout },
      { id: 'semester-2', label: 'January Semester', week1: year => nthMonday(year + 1, 1, 2), layout: sussLayout },
    ]], weekNames: { reading: 'Self Revision' } },
    { id: 'others', label: 'Others', cycles: [semesterCycle(generalSemesterLayout, 2, 22), trimesterCycle] },
  ],
  polytechnic: [
    { id: 'sp', label: 'SP', cycles: [polytechnicCycle(spLayouts)], weekNames: { recess: 'Vacation', finals: 'Examinations' } },
    { id: 'np', label: 'NP', cycles: [polytechnicCycle(npLayouts)], weekNames: { recess: 'Break', finals: 'Study and Examination' } },
    { id: 'tp', label: 'TP', cycles: [polytechnicCycle(tpLayouts, ['April Semester', 'October Semester'])],
      weekNames: { recess: 'Term Break', finals: 'Examination' } },
    { id: 'nyp', label: 'NYP', cycles: [polytechnicCycle(nypLayouts)], weekNames: { recess: 'Mid-Semester Break', finals: 'Study and Exam' } },
    { id: 'rp', label: 'RP', cycles: [polytechnicCycle(rpLayouts)], weekNames: { recess: 'Break', finals: 'Final Assessment' } },
    { id: 'others', label: 'Others', cycles: [polytechnicCycle(nypLayouts)], weekNames: { recess: 'Mid-Semester Break', finals: 'Examinations' } },
  ],
};

// Secondary school and JC: four ten-week terms with the March, June and September holidays between them, starting on
// the first Monday on or after 2 January.
export const schoolYear: { week1: (year: number) => CalendarDate; layout: CalendarSegment[] } = {
  week1: (year: number) => nthMonday(year, 1, 1).compare(new CalendarDate(year, 1, 2)) < 0 ? nthMonday(year, 1, 2) : nthMonday(year, 1, 1),
  layout: [
    { weeks: 10 }, { weeks: 1, kind: 'march-holidays' }, { weeks: 10 }, { weeks: 4, kind: 'june-holidays' },
    { weeks: 10 }, { weeks: 1, kind: 'september-holidays' }, { weeks: 10 },
  ],
};

export function isInstitutionLevel(level: EducationLevel): level is InstitutionLevel {
  return level === 'university' || level === 'polytechnic';
}

export function schoolFor(level: EducationLevel, id: SchoolId): School | undefined {
  return isInstitutionLevel(level) ? schools[level].find(item => item.id === id) : undefined;
}

export function academicPeriodsFor(school: School | undefined): { id: AcademicPeriod; label: string }[] {
  const rules = school?.cycles.flat() ?? [];
  return academicPeriods.flatMap(period => {
    const rule = rules.find(item => item.id === period.id);
    return rule ? [{ id: rule.id, label: rule.label }] : [];
  });
}

// The school a saved Handbook names in `institution`, where null means Others; undefined for an unknown school or at
// secondary school and JC.
export function schoolOf(level: EducationLevel, institution: string | null): School | undefined {
  return isInstitutionLevel(level) ? schools[level].find(item => item.id === (institution ?? 'others')) : undefined;
}

// A special week's name at a school, such as NTU's revision week; secondary school and JC pass undefined.
export function specialWeekName(kind: SpecialWeekKind, school: School | undefined): string {
  return school?.weekNames?.[kind] ?? specialWeekNames[kind];
}

// The Handbook's `institution` value: the school's ID, or null for Others.
export function institutionFor(school: SchoolId): string | null {
  return school === 'others' ? null : school;
}

export function nthMonday(year: number, month: number, n: number): CalendarDate {
  const first = new CalendarDate(year, month, 1);
  return first.add({ days: (8 - weekday(first)) % 7 + (n - 1) * 7 });
}

export function mondayOfWeek(date: CalendarDate): CalendarDate {
  return date.subtract({ days: (weekday(date) + 6) % 7 });
}

// Day of the week with Sunday as 0, independent of locale.
function weekday(date: CalendarDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

// User-facing wording leaves stored record names and identifiers unchanged.
export function academicTerminology(level: EducationLevel | null | undefined) {
  const usesModules = level === 'polytechnic' || level === 'university';
  return (text: string): string => usesModules ? text : text.replace(/\bmodules?\b/gi, word => {
    const plural = word.toLowerCase() === 'modules';
    return word[0] === 'M' ? plural ? 'Classes' : 'Class' : plural ? 'classes' : 'class';
  });
}

// Global UI follows the open Handbook; individual Handbook cards use the formatter with their own level.
export function AcademicTerminologyProvider({ children }: { children: ReactNode }) {
  const query = useAcademicQuery(academicRepository.currentHandbook);
  return createElement(EducationContext, { value: query.status === 'loaded' ? query.value?.handbook.educationLevel ?? null : null }, children);
}

export function useAcademicTerminology() {
  return academicTerminology(useContext(EducationContext));
}
