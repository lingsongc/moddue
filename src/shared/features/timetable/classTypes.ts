// The class types each education level offers, or a school's own list where it has one, with the abbreviations its
// timetables use for each type. A parsed type is converted here rather than by the reading model, so it is always the same.
type ClassType = { name: string; abbreviations: string[] };

const type = (name: string, ...abbreviations: string[]): ClassType => ({ name, abbreviations });
const lecture = type('Lecture', 'LEC');
const tutorial = type('Tutorial', 'TUT');
const lab = type('Lab', 'LAB');
const seminar = type('Seminar', 'SEM');
const project = type('Project', 'PRJ');
// Every level and school offers CCA.
const cca = type('CCA');

const classTypesByLevel: Record<string, ClassType[]> = {
  university: [lecture, tutorial, lab, cca],
  polytechnic: [lecture, tutorial, lab, cca],
  jc: [lecture, tutorial, lab, cca],
  secondary: [type('Class'), lab, cca],
};

// Schools with their own list, by education level and then by school ID.
const classTypesBySchool: Record<string, Record<string, ClassType[]>> = {
  university: {
    // NUSMods' full lesson type names are listed with the abbreviations, so its imports use the same types.
    nus: [
      type('Lecture', 'LEC', 'DLEC', 'PLEC', 'Design Lecture', 'Packaged Lecture'),
      type('Tutorial', 'TUT', 'PTUT', 'TUT2', 'TUT3', 'Packaged Tutorial', 'Tutorial Type 2', 'Tutorial Type 3'),
      type('Lab', 'LAB', 'PLAB', 'Laboratory', 'Packaged Laboratory'), type('Recitation', 'REC'),
      type('Sectional', 'SEC', 'Sectional Teaching'), type('Seminar', 'SEM', 'Seminar-Style Module Class'), type('Workshop', 'WS'), cca,
    ],
    ntu: [type('Lecture', 'LEC', 'LEC/STU'), tutorial, lab, seminar, type('Design', 'DES'), project, cca],
    smu: [seminar, type('Workshop'), cca],
    sutd: [type('Lecture', 'LE'), type('Classroom', 'SC'), type('Studio'), type('Lab', 'LA'), type('Remedial', 'RM'), cca],
    sit: [lecture, tutorial, lab, type('Workshop', 'WRK'), type('Practical', 'PRC'), project, seminar, cca],
    suss: [seminar, lab, cca],
  },
};

const typesFor = (educationLevel: string, institution: string | null): ClassType[] =>
  (institution ? classTypesBySchool[educationLevel]?.[institution] : undefined) ?? classTypesByLevel[educationLevel] ?? [];

export function classTypesFor(educationLevel: string, institution: string | null = null): string[] {
  return typesFor(educationLevel, institution).map(item => item.name);
}

// A class type as a timetable shows it, such as "SEM" or "tutorial", as the offered type it names, or as shown if none.
export function classTypeOf(text: string, educationLevel: string, institution: string | null): string {
  const key = text.trim().toLowerCase();
  const match = typesFor(educationLevel, institution)
    .find(item => item.name.toLowerCase() === key || item.abbreviations.some(abbreviation => abbreviation.toLowerCase() === key));
  return match?.name ?? text.trim();
}
