// Cleans up a parsed timetable: week lists are simplified, a class number the model returned with its label ("TUT [06]") is cut down to the number,
// modules the model listed twice with the same code (or, without a code, the same name)
// become one, and a class repeated within a module is kept once. Two classes are the same when they are on the same day
// at overlapping times with the same type and a matching class number, since one student can't attend both.
import type { ParsingDraft } from './parsingDraft';

type DraftModule = ParsingDraft['modules'][number];
type DraftSlot = DraftModule['slots'][number];

const moduleKey = ({ code, name }: DraftModule): string | null => {
  const identifier = code?.trim() ? `code:${code.trim().toUpperCase()}` : name?.trim() ? `name:${name.trim().toLowerCase()}` : null;
  return identifier;
};

const typeOf = (slot: DraftSlot) => (slot.sessionType ?? '').trim().toLowerCase();
const sameNumber = (a: DraftSlot, b: DraftSlot) => a.classNumber === null || b.classNumber === null || a.classNumber.trim().toLowerCase() === b.classNumber.trim().toLowerCase();

// "TUT [06]" and "[06]" are the number 06, and a type label in front ("Tut 3") is not part of the number.
function cleanClassNumber(value: string | null): string | null {
  if (value === null) return null;
  const bracketed = /\[([^\]]*)\]/.exec(value);
  const number = (bracketed ? bracketed[1] : value.replace(/^\s*(lec(ture)?|tut(orial)?|lab|rec(itation)?|sec(tional)?|sem(inar)?)\b\.?\s*/i, '')).trim();
  return number || null;
}

// A list of weeks in a row (3, 4, 5, ...) is a weekly class and one every other week (3, 5, 7 or 4, 6, 8) is an odd or
// even weeks class, as long as it has at least three weeks; anything else stays a list.
function simplifyWeeks(pattern: DraftSlot['weekPattern']): DraftSlot['weekPattern'] {
  if (!pattern || pattern.kind !== 'selected') return pattern;
  const weeks = [...new Set(pattern.weeks)].sort((a, b) => a - b);
  if (weeks.length < 3) return { kind: 'selected', weeks };
  const step = weeks[1] - weeks[0];
  if (!weeks.every((week, index) => index === 0 || week - weeks[index - 1] === step)) return { kind: 'selected', weeks };
  if (step === 1) return { kind: 'all' };
  if (step === 2) return { kind: weeks[0] % 2 === 1 ? 'odd' : 'even' };
  return { kind: 'selected', weeks };
}

function isRepeat(a: DraftSlot, b: DraftSlot): boolean {
  return a.weekday === b.weekday && typeOf(a) === typeOf(b) && sameNumber(a, b) && a.startTime < b.endTime && b.startTime < a.endTime;
}

// Keeps the first of a repeated class and fills what it lacks from the repeat.
function addSlots(kept: DraftSlot[], incoming: DraftSlot[]): DraftSlot[] {
  const result = [...kept];
  for (const slot of incoming) {
    const index = result.findIndex(item => isRepeat(item, slot));
    if (index < 0) { result.push(slot); continue; }
    const first = result[index];
    result[index] = {
      ...first, location: first.location ?? slot.location, classNumber: first.classNumber ?? slot.classNumber,
      sessionType: first.sessionType ?? slot.sessionType, weekPattern: first.weekPattern ?? slot.weekPattern,
    };
  }
  return result;
}

const withCleanNumber = (slot: DraftSlot): DraftSlot => ({ ...slot, classNumber: cleanClassNumber(slot.classNumber), weekPattern: simplifyWeeks(slot.weekPattern) });

export function mergeParsedModules(draft: ParsingDraft): ParsingDraft {
  const modules: DraftModule[] = [];
  const byKey = new Map<string, number>();
  for (const module of draft.modules) {
    const key = moduleKey(module);
    const index = key === null ? undefined : byKey.get(key);
    if (index === undefined) {
      if (key !== null) byKey.set(key, modules.length);
      modules.push({ ...module, slots: addSlots([], module.slots.map(withCleanNumber)) });
      continue;
    }
    const first = modules[index];
    modules[index] = { ...first, code: first.code ?? module.code, name: first.name ?? module.name, slots: addSlots(first.slots, module.slots.map(withCleanNumber)) };
  }
  return { ...draft, modules };
}
