// The class types each education level offers.
const classTypesByLevel: Record<string, string[]> = {
  university: ['Lecture', 'Tutorial', 'Lab', 'Recitation', 'Sectional'],
  polytechnic: ['Lecture', 'Tutorial', 'Lab'],
  jc: ['Lecture', 'Tutorial', 'Lab'],
  secondary: ['Class', 'Lab'],
};

export function classTypesFor(educationLevel: string): string[] {
  return classTypesByLevel[educationLevel] ?? [];
}
