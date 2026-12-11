// An unfinished Handbook setup saved on this device so setup resumes after the app closes: the step, the details as typed
// and the dates. A stored draft is untrusted, so it is checked when read and ignored if it does not match.
import * as v from 'valibot';
import { parseRealDate } from '../../time/realDate';
import { educationLevelIds, specialWeekKinds } from '../academic/domain/academicRecords';
import { academicPeriods, isInstitutionLevel, schoolFor, schools, type AcademicPeriod, type SchoolId } from './schools';
import type { SetupDates } from './setupDates';
import type { EducationLevel } from './educationLevels';

export type SetupDraft = {
  version: 1;
  step: 1 | 2 | 3;
  level: EducationLevel;
  schoolId: SchoolId;
  period: AcademicPeriod;
  study: string;
  year: string;
  customName: string | null;
  dates: SetupDates & { key: string };
};

const schoolIds = [...new Set(Object.values(schools).flat().map(school => school.id))];
// A date not yet picked is empty; any other text must be a real date, since the date fields parse it.
const dateText = v.union([v.literal(''), v.pipe(v.string(), v.check(text => parseRealDate(text) !== null))]);
const range = v.tuple([dateText, dateText]);
const draftSchema = v.object({
  version: v.literal(1),
  step: v.picklist([1, 2, 3]),
  level: v.picklist(educationLevelIds),
  schoolId: v.picklist(schoolIds),
  period: v.picklist(academicPeriods.map(period => period.id)),
  study: v.string(),
  year: v.string(),
  customName: v.nullable(v.string()),
  dates: v.object({
    key: v.string(),
    handbook: range,
    teaching: range,
    specialWeeks: v.array(v.object({ kind: v.picklist(specialWeekKinds), label: v.string(), start: dateText, end: dateText })),
  }),
});

export function parseSetupDraft(value: unknown): SetupDraft | null {
  const result = v.safeParse(draftSchema, value);
  if (!result.success) return null;
  const draft = result.output;
  if (isInstitutionLevel(draft.level) && !schoolFor(draft.level, draft.schoolId)) return null;
  return draft;
}
