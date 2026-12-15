// Warnings Handbook setup shows without blocking: another Handbook for the same academic period, and how a new Handbook's
// start meets the end of the current one.
import type { HandbookRecord } from '../academic/domain/academicRecords';

type PeriodDetails = Pick<HandbookRecord, 'id' | 'educationLevel' | 'institution' | 'academicYear' | 'academicPeriod'>;
export type Handover = { kind: 'joins' | 'gap' | 'overlap'; name: string; end: string; days: number };

export function duplicateHandbook(existing: HandbookRecord[], draft: PeriodDetails): HandbookRecord | undefined {
  return existing.find(handbook => handbook.id !== draft.id && handbook.educationLevel === draft.educationLevel
    && handbook.institution === draft.institution && handbook.academicYear === draft.academicYear
    && handbook.academicPeriod === draft.academicPeriod);
}

// Only a Handbook that starts after the current one starts hands over from it; an earlier one is not compared.
export function handoverFrom(current: HandbookRecord | null, start: string): Handover | null {
  if (!current?.startDate || !current.endDate || !start || start <= current.startDate) return null;
  const days = daysBetween(current.endDate, start) - 1;
  const kind = days === 0 ? 'joins' : days > 0 ? 'gap' : 'overlap';
  return { kind, name: current.name, end: current.endDate, days: Math.abs(days) };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
