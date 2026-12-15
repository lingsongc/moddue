// Parsing draft contract (docs/schemas/parsing-draft.schema.json): the modules and classes read from a timetable image,
// using the Module and Slot record fields that an image can show. The app adds IDs, the Handbook and the timezone when
// the user accepts it.
import * as v from 'valibot';
import { moduleFields, slotFields } from '../academic/domain/academicRecords';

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
