// Handbook details that setup starts from: defaults for a device's first Handbook, or, for a New Handbook, the current
// Handbook's level and school moved on to the next academic period, and to the next year of study when a new academic
// year starts.
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { studyYearsFor, type EducationLevel } from './educationLevels';
import { isInstitutionLevel, schoolFor, type AcademicPeriod, type SchoolId } from './schools';

export type SetupDetails = { level: EducationLevel; schoolId: SchoolId; period: AcademicPeriod; studyYear: number; startingYear: number };
type PrefillSource = Pick<HandbookRecord, 'educationLevel' | 'institution' | 'academicPeriod' | 'academicYear' | 'studyYear'>;

export const defaultSetupDetails: SetupDetails = { level: 'university', schoolId: 'nus', period: 'semester-1', studyYear: 2, startingYear: 2026 };

export function nextHandbookDetails(current: PrefillSource): SetupDetails {
  const level = current.educationLevel;
  const startingYear = Number(/^\d{4}/.exec(current.academicYear ?? '')?.[0] ?? defaultSetupDetails.startingYear);
  const nextStudyYear = Math.min(current.studyYear + 1, studyYearsFor(level));
  if (!isInstitutionLevel(level)) {
    return { ...defaultSetupDetails, level, studyYear: nextStudyYear, startingYear: startingYear + 1 };
  }
  const known = current.institution ? schoolFor(level, current.institution as SchoolId) : undefined;
  const school = known ?? schoolFor(level, 'others')!;
  const cycle = school.cycles.find(rules => rules.some(rule => rule.id === current.academicPeriod));
  if (!cycle) return { level, schoolId: school.id, period: school.cycles[0][0].id, studyYear: current.studyYear, startingYear };
  const index = cycle.findIndex(rule => rule.id === current.academicPeriod);
  const opensNextYear = index === cycle.length - 1;
  return {
    level,
    schoolId: school.id,
    period: cycle[(index + 1) % cycle.length].id,
    studyYear: opensNextYear ? nextStudyYear : current.studyYear,
    startingYear: opensNextYear ? startingYear + 1 : startingYear,
  };
}
