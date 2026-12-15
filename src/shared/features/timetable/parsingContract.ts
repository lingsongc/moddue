// What the app and the Worker agree on for a timetable parsing request: its headers, its image limits and the education
// levels and schools the Worker accepts. The Worker reads the level and school from fixed lists, never from free text.
import type { EducationLevel } from '../handbooks/educationLevels';
import type { SchoolId } from '../handbooks/schools';

export const deviceIdHeader = 'Moddue-Device-Id';
export const levelHeader = 'Moddue-Education-Level';
export const schoolHeader = 'Moddue-School';

export const maxImageBytes = 1024 * 1024;
export const maxImageEdge = 1600;

export const parseLevels = ['secondary', 'jc', 'polytechnic', 'university'] as const satisfies readonly EducationLevel[];
export const parseSchools = ['nus', 'ntu', 'smu', 'sutd', 'sit', 'suss', 'sp', 'np', 'tp', 'nyp', 'rp', 'others'] as const satisfies readonly SchoolId[];

export type ParseLevel = (typeof parseLevels)[number];
export type ParseSchool = (typeof parseSchools)[number];

export const isParseLevel = (value: string): value is ParseLevel => (parseLevels as readonly string[]).includes(value);
export const isParseSchool = (value: string): value is ParseSchool => (parseSchools as readonly string[]).includes(value);
