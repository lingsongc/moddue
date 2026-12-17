// Turns a parsing draft into modules and classes for the Manual timetable editor to review. Modules are matched to the
// open Handbook's by code, or by title for school levels; classes already in the timetable are skipped, so importing the
// same image again adds nothing. A class whose weeks the image didn't show has no weeks set, so it runs every week.
// Class types are converted to the school's own names, and a school whose timetable is laid out in fixed blocks has each
// class widened to the whole blocks it fills.
// Each reviewed module also reports which draft modules it came from, so the draft can shrink as modules are saved.
import { clockToMinutes } from '../../time/clockTime';
import { classTypeOf } from './classTypes';
import type { ParsingDraft } from './parsingDraft';
import { isSameClass, usesModuleCodes, weekdays, type ModuleDraft, type SessionDraft } from './timetableDraft';

const weekdayCodes = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

type DraftModule = ParsingDraft['modules'][number];
// The draft modules that fed each editor module, by editor module ID.
export type ImportSources = Record<string, DraftModule[]>;

export type ImportedTimetable = {
  modules: ModuleDraft[];
  sessions: SessionDraft[];
  // The modules that got something new, in timetable order, for the user to review.
  reviewIds: string[];
  sources: ImportSources;
};

type Existing = { level: string; institution: string | null; modules: ModuleDraft[]; sessions: SessionDraft[] };

// Schools whose classes fill whole blocks of this many minutes, by education level and school ID. NTU shows "0930to1020"
// for a class that holds its half-hour block until 10:30, and SMU shows "8:15AM - 11:30AM" for one filling 8:00 to 12:00.
const blockMinutes: Record<string, Record<string, number>> = { university: { ntu: 30, smu: 60 } };
const lastMinute = 24 * 60 - 1;
// A class parsed as ending at 23:59 runs to midnight.
const endOfDay = 24 * 60;

export function importParsingDraft(draft: ParsingDraft, { level, institution, modules: existing, sessions: existingSessions }: Existing): ImportedTimetable {
  const usesCodes = usesModuleCodes(level);
  const block = institution ? blockMinutes[level]?.[institution] : undefined;
  const startOf = (start: number) => block ? Math.floor(start / block) * block : start;
  const endOf = (end: number) => block ? Math.min(Math.ceil(end / block) * block, lastMinute) : end;
  const identifierOf = (module: { code: string; title: string }) => (usesCodes ? module.code : module.title).trim().toLowerCase();
  const known = [...existing];
  const modules: ModuleDraft[] = [];
  const sessions: SessionDraft[] = [];
  const kept = [...existingSessions];
  const sources: ImportSources = {};
  const touch = (moduleId: string, parsed: DraftModule) => {
    sources[moduleId] ??= [];
    if (!sources[moduleId].includes(parsed)) sources[moduleId].push(parsed);
  };

  for (const parsed of draft.modules) {
    // School levels name a subject only by its title, so a code with no name becomes the title rather than being dropped.
    const incoming = usesCodes ? { code: parsed.code ?? '', title: parsed.name ?? '' } : { code: '', title: parsed.name ?? parsed.code ?? '' };
    const identifier = identifierOf(incoming);
    let module = identifier ? known.find(item => identifierOf(item) === identifier) : undefined;
    if (!module) {
      module = { id: crypto.randomUUID(), ...incoming, colour: null };
      known.push(module);
      modules.push(module);
      touch(module.id, parsed);
    }
    for (const slot of parsed.slots) {
      const session: SessionDraft = {
        id: crypto.randomUUID(), moduleId: module.id, day: weekdays[weekdayCodes.indexOf(slot.weekday)],
        start: startOf(clockToMinutes(slot.startTime)), end: endOf(clockToMinutes(slot.endTime)) === lastMinute ? endOfDay : endOf(clockToMinutes(slot.endTime)), location: slot.location ?? '',
        type: classTypeOf(slot.sessionType ?? '', level, institution), group: slot.classNumber ?? '',
        ...slot.weekPattern ? { weeks: slot.weekPattern } : {},
      };
      if (kept.some(item => isSameClass(item, session))) continue;
      kept.push(session);
      sessions.push(session);
      touch(module.id, parsed);
    }
  }
  return { modules, sessions, reviewIds: known.filter(item => sources[item.id]).map(item => item.id), sources };
}

// The draft without the modules whose classes were saved or removed, so a reload doesn't bring them back.
export function withoutModules(draft: ParsingDraft, removed: DraftModule[]): ParsingDraft {
  return { ...draft, modules: draft.modules.filter(item => !removed.includes(item)) };
}
