// Module or Class wording for each education level, with the provider that follows the open Handbook.
import { createContext, useContext, type ReactNode } from 'react';
import { academicRepository } from '../academic/data-access/academicStore';
import { useLocalQuery } from '../../data/localQueries';
import type { EducationLevel } from './educationLevels';

const EducationContext = createContext<EducationLevel | null>(null);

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
  const { query } = useLocalQuery(['current-handbook'], academicRepository.currentHandbook);
  const level = query.status === 'loaded' ? query.value?.handbook.educationLevel ?? null : null;
  return <EducationContext value={level}>{children}</EducationContext>;
}

export function useAcademicTerminology() {
  return academicTerminology(useEducationLevel());
}

export function useEducationLevel() {
  return useContext(EducationContext);
}
