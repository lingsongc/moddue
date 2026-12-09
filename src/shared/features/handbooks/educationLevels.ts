// Education levels offered by Handbook and timetable setup, in the order PRODUCT lists them, with how many years of
// study or school levels each has.
export type EducationLevel = 'secondary' | 'jc' | 'polytechnic' | 'university';

export const educationLevels: { id: EducationLevel; label: string; studyYears: number }[] = [
  { id: 'secondary', label: 'Secondary School', studyYears: 5 },
  { id: 'jc', label: 'Junior College', studyYears: 2 },
  { id: 'polytechnic', label: 'Polytechnic', studyYears: 3 },
  { id: 'university', label: 'University', studyYears: 6 },
];

export function studyYearsFor(level: EducationLevel): number {
  return educationLevels.find(item => item.id === level)!.studyYears;
}
