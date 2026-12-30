// Unsaved timetable draft types, validation, labels and module colours (each id names a `--module-<id>` theme colour),
// independent of storage and calendar calculation.
import { countLabel, joinLabels } from '../../text/countLabel';
import { endOfDay, lastMinute, minutesToClock } from '../../time/clockTime';

export type ModuleDraft = { id: string; code: string; title: string; colour: string | null };
// Which teaching weeks a class runs in; a class without one runs every week. Selected weeks come from other sources and
// are kept and can be chosen in the editor.
export type WeekPattern = { kind: 'all' | 'odd' | 'even' } | { kind: 'selected'; weeks: number[] };
export type ClassDraft = {
  id: string; moduleId: string; day: string; start: number | null; end: number | null;
  location: string; type: string; group: string; weeks?: WeekPattern;
};
export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const weekdayOptions = weekdays.map(day => ({ id: day, label: weekdayLabel(day) }));
export const moduleColours = [
  { id: 'sky', label: 'Sky' }, { id: 'teal', label: 'Teal' }, { id: 'green', label: 'Green' }, { id: 'olive', label: 'Olive' },
  { id: 'ochre', label: 'Ochre' }, { id: 'rust', label: 'Rust' }, { id: 'rose', label: 'Rose' }, { id: 'berry', label: 'Berry' },
  { id: 'violet', label: 'Violet' }, { id: 'slate', label: 'Slate' },
];

export function weekdayLabel(day: string): string {
  return day.charAt(0).toUpperCase() + day.slice(1);
}

// Null for a class that runs every week.
export function weeksLabel(weeks: WeekPattern | undefined): string | null {
  if (!weeks) return null;
  if (weeks.kind !== 'selected') return weeks.kind === 'all' ? null : weeks.kind === 'odd' ? 'Odd Weeks' : 'Even Weeks';
  return `${weeks.weeks.length === 1 ? 'Week' : 'Weeks'} ${weekRuns(weeks.weeks)}`;
}

// Listed weeks with runs of three or more in a row shortened: 3, 4, 5, 6 and 9 become "3–6, 9".
function weekRuns(weeks: number[]): string {
  const sorted = [...weeks].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let start = 0; start < sorted.length;) {
    let end = start;
    while (sorted[end + 1] === sorted[end] + 1) end += 1;
    if (end - start >= 2) parts.push(`${sorted[start]}–${sorted[end]}`);
    else parts.push(...sorted.slice(start, end + 1).map(String));
    start = end + 1;
  }
  return parts.join(', ');
}

export function formatMinutes(minutes: number | null): string {
  return minutes === null ? '—' : minutesToClock(minutes);
}

// A class's type choices: none, the level's types, then a saved type the level doesn't offer, such as one from an import,
// so it isn't lost.
export function classTypeOptions(classTypes: string[], current: string): string[] {
  return ['', ...classTypes, ...(current && !classTypes.includes(current) ? [current] : [])];
}

// A module's colour as a CSS value; a module without one uses the first colour.
export function moduleColourValue(colour: string | null): string {
  return `var(--module-${colour ?? moduleColours[0].id})`;
}

// Universities and polytechnics identify modules by code; other education levels by title.
export function usesModuleCodes(educationLevel: string): boolean {
  return educationLevel === 'university' || educationLevel === 'polytechnic';
}

export function moduleLabel(module: ModuleDraft): string {
  return module.code || module.title;
}

// Says what goes to the bin with a module, so the user knows before confirming.
export function moduleDeletionMessage({ classes, tasks, events, notes = 0, files = 0 }: { classes: number; tasks: number; events: number; notes?: number; files?: number }): string {
  const contents = [
    ...classes ? [countLabel(classes, 'weekly class', 'weekly classes')] : [],
    ...tasks ? [countLabel(tasks, 'task', 'tasks')] : [],
    ...events ? [countLabel(events, 'event', 'events')] : [],
    ...notes ? [countLabel(notes, 'note', 'notes')] : [],
    ...files ? [countLabel(files, 'file', 'files')] : [],
  ];
  return contents.length ? `${joinLabels(contents)} will move to the bin with it.` : 'It will move to the bin.';
}

export function assignModuleColour(identifier: string, modules: ModuleDraft[]): string {
  let hash = 0;
  for (const character of identifier.trim().toLowerCase()) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  const preferred = hash % moduleColours.length;
  const used = new Set(modules.map(module => module.colour));
  for (let offset = 0; offset < moduleColours.length; offset++) {
    const colour = moduleColours[(preferred + offset) % moduleColours.length].id;
    if (!used.has(colour)) return colour;
  }
  return moduleColours[preferred].id;
}

export function moduleError(candidate: ModuleDraft, modules: ModuleDraft[], usesCodes: boolean): string | null {
  const identifier = (usesCodes ? candidate.code : candidate.title).trim().toLowerCase();
  if (!identifier) return usesCodes ? 'Enter a module code.' : 'Enter a module title.';
  if (modules.some(item => item.id !== candidate.id &&
    (usesCodes ? item.code : item.title).trim().toLowerCase() === identifier)) {
    return usesCodes ? 'This module code is already in the timetable.' : 'This module title is already in the timetable.';
  }
  return null;
}

export function classError(candidate: ClassDraft, classes: ClassDraft[], modules: ModuleDraft[]): string | null {
  if (!modules.some(item => item.id === candidate.moduleId)) return 'Choose a module.';
  if (!weekdays.includes(candidate.day)) return 'Choose a weekday.';
  if (!hasValidTimes(candidate)) return 'End time can\'t be the same as the start time.';
  if (candidate.weeks?.kind === 'selected' && !candidate.weeks.weeks.length) return 'Choose at least one week.';
  if (classes.some(item => item.id !== candidate.id && isSameClass(item, candidate))) return 'This class is already in the timetable.';
  return null;
}

// Whether two classes are the same module, day, time, place, type, group and weeks, whatever their IDs.
export function isSameClass(a: ClassDraft, b: ClassDraft): boolean {
  return a.day === b.day && a.start === b.start && a.end === b.end && sameDetails(a, b) && sameWeeks(a.weeks, b.weeks);
}

function sameDetails(a: ClassDraft, b: ClassDraft): boolean {
  return a.moduleId === b.moduleId && a.location.trim() === b.location.trim() && a.type === b.type && a.group.trim() === b.group.trim();
}

function sameWeeks(a: WeekPattern | undefined, b: WeekPattern | undefined): boolean {
  return JSON.stringify(a ?? { kind: 'all' }) === JSON.stringify(b ?? { kind: 'all' });
}

// Classes without a valid time range are left out, since they cannot overlap anything yet. Classes whose weeks never
// coincide, such as odd-week and even-week classes, don't overlap each other.
export function hasOverlaps(classes: ClassDraft[]): boolean {
  const timed = classes.filter(hasValidTimes).flatMap(classDraft => splitOvernight(classDraft, () => classDraft.id, Number.MAX_SAFE_INTEGER));
  return timed.some((item, index) => timed.slice(index + 1).some(other =>
    item.day === other.day && item.start! < other.end! && other.start! < item.end! && weeksCoincide(item.weeks, other.weeks)));
}

function weeksCoincide(a: WeekPattern | undefined, b: WeekPattern | undefined): boolean {
  const [first, second] = [a ?? { kind: 'all' as const }, b ?? { kind: 'all' as const }];
  const fits = (kind: WeekPattern['kind']) => (week: number) => (kind !== 'odd' && kind !== 'even') || week % 2 === (kind === 'odd' ? 1 : 0);
  if (first.kind === 'selected' && second.kind === 'selected') return first.weeks.some(week => second.weeks.includes(week));
  if (first.kind === 'selected') return first.weeks.some(fits(second.kind));
  if (second.kind === 'selected') return second.weeks.some(fits(first.kind));
  return first.kind === 'all' || second.kind === 'all' || first.kind === second.kind;
}

export function moduleSetupError(candidate: ModuleDraft, modules: ModuleDraft[], classes: ClassDraft[], usesCodes: boolean): string | null {
  const problem = moduleError(candidate, modules, usesCodes);
  if (problem) return problem;
  for (const classDraft of classes.filter(item => item.moduleId === candidate.id)) {
    const problem = classError(classDraft, classes, modules);
    if (problem) return problem;
  }
  return null;
}

// Validates a module and its classes, trims its text and gives it a colour the first time it completes.
export function completeModuleDraft(
  id: string, modules: ModuleDraft[], classes: ClassDraft[], usesCodes: boolean,
): { module: ModuleDraft; error: null } | { module: null; error: string } {
  const current = modules.find(item => item.id === id);
  if (!current) return { module: null, error: 'This module is no longer in the timetable.' };
  const candidate = { ...current, code: usesCodes ? current.code.trim() : '', title: current.title.trim() };
  const error = moduleSetupError(candidate, modules, classes, usesCodes);
  if (error) return { module: null, error };
  if (candidate.colour === null) {
    candidate.colour = assignModuleColour(moduleLabel(candidate), modules.filter(item => item.id !== id && item.colour !== null));
  }
  return { module: candidate, error: null };
}

function hasValidTimes(classDraft: ClassDraft): boolean {
  const { start, end } = classDraft;
  return start !== null && end !== null && Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= lastMinute && end >= 0 && end <= endOfDay && start !== end;
}

// A class that ends before it starts runs past midnight; it is stored as two slots, so a class is whole until it is saved.
function crossesMidnight(classDraft: ClassDraft): boolean {
  return classDraft.start !== null && classDraft.end !== null && classDraft.end < classDraft.start;
}

// The class's slots as stored: itself, or for one running past midnight its part up to 24:00 and its part from 00:00 on
// the next day, which is the next week's day after a Sunday.
export function splitOvernight(classDraft: ClassDraft, newId: () => string, weekCount: number): ClassDraft[] {
  if (!crossesMidnight(classDraft)) return [classDraft];
  const first = { ...classDraft, end: endOfDay };
  if (classDraft.end === 0) return [first];
  const nextDay = weekdays[(weekdays.indexOf(classDraft.day) + 1) % 7];
  const weeks = classDraft.day === 'sunday' ? shiftedWeeks(classDraft.weeks, weekCount) : classDraft.weeks;
  return weeks === null ? [first] : [first, { ...classDraft, id: newId(), day: nextDay, start: 0, ...weeks ? { weeks } : {} }];
}

// The reverse of splitOvernight, for the editor: a slot running to 24:00 joins the next day's slot from 00:00 when the two
// are otherwise the same class, becoming one class that ends before it starts. `partners` maps each joined class to the ID
// of its second slot, so saving it again updates that slot. A slot running to 24:00 on its own ends at 00:00.
export function joinOvernight(classes: ClassDraft[], weekCount: number): { classes: ClassDraft[]; partners: Record<string, string> } {
  const secondOf = new Map<string, ClassDraft>();
  const seconds = new Set<string>();
  for (const first of classes) {
    if (first.end !== endOfDay || !first.start || seconds.has(first.id)) continue;
    const second = classes.find(other => other.id !== first.id && !seconds.has(other.id) && !secondOf.has(other.id) && continuesOn(first, other, weekCount));
    if (second) { secondOf.set(first.id, second); seconds.add(second.id); }
  }
  const joined = classes.filter(classDraft => !seconds.has(classDraft.id)).map(classDraft => {
    const second = secondOf.get(classDraft.id);
    if (second) return { ...classDraft, end: second.end };
    return classDraft.end === endOfDay && classDraft.start ? { ...classDraft, end: 0 } : classDraft;
  });
  return { classes: joined, partners: Object.fromEntries([...secondOf].map(([id, second]) => [id, second.id])) };
}

function continuesOn(first: ClassDraft, second: ClassDraft, weekCount: number): boolean {
  const weeks = first.day === 'sunday' ? shiftedWeeks(first.weeks, weekCount) : first.weeks;
  return second.day === weekdays[(weekdays.indexOf(first.day) + 1) % 7] && second.start === 0 && !!second.end
    && sameDetails(first, second) && weeks !== null && sameWeeks(second.weeks, weeks);
}

// Weeks one week later, as for the Monday after a Sunday class; null when none of them is left.
function shiftedWeeks(weeks: WeekPattern | undefined, weekCount: number): WeekPattern | undefined | null {
  if (!weeks || weeks.kind === 'all') return weeks;
  if (weeks.kind === 'selected') {
    const later = weeks.weeks.map(week => week + 1).filter(week => week <= weekCount);
    return later.length ? { kind: 'selected', weeks: later } : null;
  }
  return { kind: weeks.kind === 'odd' ? 'even' : 'odd' };
}

// Editing one class from the timetable grid: a class that runs past midnight is joined back into one, and the edited class
// becomes the slots to write and the slot to remove.
export type ClassToEdit = { classDraft: ClassDraft; partnerId: string | null };
export type ClassEditResult = { error: string } | { slots: ClassDraft[]; removedIds: string[] };

/** The class that includes the slot, with the id of its second slot when it runs past midnight; null if the slot is gone. */
export function classToEdit(slotId: string, moduleClasses: ClassDraft[], weekCount: number): ClassToEdit | null {
  const { classes, partners } = joinOvernight(moduleClasses, weekCount);
  const classDraft = classes.find(item => item.id === slotId || partners[item.id] === slotId);
  return classDraft ? { classDraft: withAllWeeks(classDraft, weekCount), partnerId: partners[classDraft.id] ?? null } : null;
}

// Selected weeks that cover every teaching week are the same as running every week, so the editor offers Every Week.
function withAllWeeks(classDraft: ClassDraft, weekCount: number): ClassDraft {
  const weeks = classDraft.weeks;
  if (weeks?.kind !== 'selected') return classDraft;
  const covers = Array.from({ length: weekCount }, (_, index) => index + 1).every(week => weeks.weeks.includes(week));
  return covers ? { ...classDraft, weeks: { kind: 'all' } } : classDraft;
}

/** The slots that store the edited class, and the second slot to remove when it no longer runs past midnight. */
export function classEditResult(edited: ClassDraft, partnerId: string | null, stored: ClassDraft[], modules: ModuleDraft[], weekCount: number, newId: () => string): ClassEditResult {
  const slots = splitOvernight(edited, () => partnerId ?? newId(), weekCount);
  const others = stored.filter(item => item.id !== edited.id && item.id !== partnerId);
  const error = slots.map(slot => classError(slot, [...others, ...slots], modules)).find(message => message !== null);
  if (error) return { error };
  return { slots, removedIds: partnerId && !slots.some(slot => slot.id === partnerId) ? [partnerId] : [] };
}
