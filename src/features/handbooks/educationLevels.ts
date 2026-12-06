// Education levels offered by Handbook and timetable setup, in the order PRODUCT lists them.
export type EducationLevel = 'secondary' | 'jc' | 'university';

export const educationLevels: { id: EducationLevel; label: string }[] = [
  { id: 'secondary', label: 'Secondary school' },
  { id: 'jc', label: 'Junior college' },
  { id: 'university', label: 'University' },
];
