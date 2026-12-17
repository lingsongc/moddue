// What the app and the Worker agree on for a timetable parsing request: its headers, its image limits, the education
// levels and schools the Worker accepts, and the parsing draft it returns. The Worker reads the level and school from
// fixed lists, never from free text.
import * as v from 'valibot';
import { moduleFields, slotFields } from '../academic/domain/academicRecords';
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

// The levels whose timetables are read from images. The model's terms exclude services likely to be used by under-18s, so
// only university is offered; the other levels keep their instructions but are refused.
export const offeredParseLevels = ['university'] as const satisfies readonly ParseLevel[];

export const isParseLevel = (value: string): value is ParseLevel => (parseLevels as readonly string[]).includes(value);
export const isOfferedParseLevel = (value: string): boolean => (offeredParseLevels as readonly string[]).includes(value);
export const isParseSchool = (value: string): value is ParseSchool => (parseSchools as readonly string[]).includes(value);

// The parsing draft (docs/schemas/parsing-draft.schema.json): the Module and Slot fields an image can show.

// Bounds on untrusted model output, well above any real timetable.
const maxModules = 40;
const maxSlotsPerModule = 60;

const draftSlot = v.pipe(v.strictObject(v.omit(slotFields, ['moduleId', 'timezone']).entries, 'Invalid class'),
  v.check(slot => slot.startTime < slot.endTime, 'End time must be after start time.'));

const draftModule = v.pipe(v.strictObject({
  ...v.omit(moduleFields, ['colour']).entries,
  slots: v.pipe(v.array(draftSlot, 'Invalid classes'), v.maxLength(maxSlotsPerModule, 'Too many classes')),
}, 'Invalid module'), v.check(module => module.code !== null || module.name !== null, 'Enter a module code or name.'));

export const parsingDraftSchema = v.strictObject({
  draftVersion: v.literal(1, 'Unsupported draft version'),
  modules: v.pipe(v.array(draftModule, 'Invalid modules'), v.maxLength(maxModules, 'Too many modules')),
}, 'Invalid timetable draft');

export type ParsingDraft = v.InferOutput<typeof parsingDraftSchema>;
