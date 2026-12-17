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

// NUSMods' lesson types: the short name its share links use, the full name its API uses, and the type it is here.
const nusmodsLessons: [short: string, full: string, name: string][] = [
  ['LEC', 'Lecture', 'Lecture'], ['DLEC', 'Design Lecture', 'Lecture'], ['PLEC', 'Packaged Lecture', 'Lecture'],
  ['TUT', 'Tutorial', 'Tutorial'], ['PTUT', 'Packaged Tutorial', 'Tutorial'], ['TUT2', 'Tutorial Type 2', 'Tutorial'], ['TUT3', 'Tutorial Type 3', 'Tutorial'],
  ['LAB', 'Laboratory', 'Lab'], ['PLAB', 'Packaged Laboratory', 'Lab'], ['REC', 'Recitation', 'Recitation'],
  ['SEC', 'Sectional Teaching', 'Sectional'], ['SEM', 'Seminar-Style Module Class', 'Seminar'], ['WS', 'Workshop', 'Workshop'],
];

/** NUSMods' full lesson type name for each short name in its share links. */
export const nusmodsLessonTypes: Record<string, string> = Object.fromEntries(nusmodsLessons.map(([short, full]) => [short, full]));

const nusTypes = ['Lecture', 'Tutorial', 'Lab', 'Recitation', 'Sectional', 'Seminar', 'Workshop']
  .map(name => type(name, ...nusmodsLessons.filter(lesson => lesson[2] === name).flatMap(([short, full]) => [short, full])));

// Schools with their own list, by education level and then by school ID.
const classTypesBySchool: Record<string, Record<string, ClassType[]>> = {
  university: {
    // NUSMods' short and full lesson type names both name these types, so its imports use the same types.
    nus: [...nusTypes, cca],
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
