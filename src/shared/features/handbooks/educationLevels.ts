// Education levels offered by Handbook and timetable setup, in the order PRODUCT lists them.
export type EducationLevel = 'secondary' | 'jc' | 'polytechnic' | 'university';

export const educationLevels: { id: EducationLevel; label: string }[] = [
  { id: 'secondary', label: 'Secondary School' },
  { id: 'jc', label: 'Junior College' },
  { id: 'polytechnic', label: 'Polytechnic' },
  { id: 'university', label: 'University' },
];
