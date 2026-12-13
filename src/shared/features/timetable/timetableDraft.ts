// Unsaved timetable draft types, validation, labels and module colours (each id names a `--module-<id>` theme colour),
// independent of storage and calendar calculation.
import { countLabel, joinLabels } from '../../text/countLabel';
import { minutesToClock } from '../../time/clockTime';

export type ModuleDraft = { id: string; code: string; title: string; colour: string | null };
// Which teaching weeks a class runs in; a class without one runs every week. Selected weeks come from other sources and
// are kept, but the editor offers only every, odd and even weeks.
export type WeekPattern = { kind: 'all' | 'odd' | 'even' } | { kind: 'selected'; weeks: number[] };
export type SessionDraft = {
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
  return `${weeks.weeks.length === 1 ? 'Week' : 'Weeks'} ${[...weeks.weeks].sort((a, b) => a - b).join(', ')}`;
}

export function formatMinutes(minutes: number | null): string {
  return minutes === null ? '—' : minutesToClock(minutes);
}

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
export function moduleDeletionMessage({ classes, tasks, events }: { classes: number; tasks: number; events: number }): string {
  const contents = [
    ...classes ? [countLabel(classes, 'weekly class', 'weekly classes')] : [],
    ...tasks ? [countLabel(tasks, 'task', 'tasks')] : [],
    ...events ? [countLabel(events, 'event', 'events')] : [],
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

export function sessionError(candidate: SessionDraft, sessions: SessionDraft[], modules: ModuleDraft[]): string | null {
  if (!modules.some(item => item.id === candidate.moduleId)) return 'Choose a module.';
  if (!weekdays.includes(candidate.day)) return 'Choose a weekday.';
  if (!hasValidTimes(candidate)) return 'End time must be after start time on the same day.';
  if (sessions.some(item => item.id !== candidate.id && item.moduleId === candidate.moduleId &&
    item.day === candidate.day && item.start === candidate.start && item.end === candidate.end &&
    item.location.trim() === candidate.location.trim() && item.type === candidate.type && item.group.trim() === candidate.group.trim() &&
    JSON.stringify(item.weeks ?? { kind: 'all' }) === JSON.stringify(candidate.weeks ?? { kind: 'all' }))) {
    return 'This class is already in the timetable.';
  }
  return null;
}

// Sessions without a valid time range are left out, since they cannot overlap anything yet. Odd-week and even-week
// classes never meet, so they don't overlap each other.
export function hasOverlaps(sessions: SessionDraft[]): boolean {
  const timed = sessions.filter(hasValidTimes);
  return timed.some((item, index) => timed.slice(index + 1).some(other =>
    item.day === other.day && item.start! < other.end! && other.start! < item.end! && !alternateWeeks(item.weeks, other.weeks)));
}

function alternateWeeks(a: WeekPattern | undefined, b: WeekPattern | undefined): boolean {
  return (a?.kind === 'odd' && b?.kind === 'even') || (a?.kind === 'even' && b?.kind === 'odd');
}

export function moduleSetupError(candidate: ModuleDraft, modules: ModuleDraft[], sessions: SessionDraft[], usesCodes: boolean): string | null {
  const problem = moduleError(candidate, modules, usesCodes);
  if (problem) return problem;
  for (const session of sessions.filter(item => item.moduleId === candidate.id)) {
    const problem = sessionError(session, sessions, modules);
    if (problem) return problem;
  }
  return null;
}

// Validates a module and its classes, trims its text and gives it a colour the first time it completes.
export function completeModuleDraft(
  id: string, modules: ModuleDraft[], sessions: SessionDraft[], usesCodes: boolean,
): { module: ModuleDraft; error: null } | { module: null; error: string } {
  const current = modules.find(item => item.id === id);
  if (!current) return { module: null, error: 'This module is no longer in the timetable.' };
  const candidate = { ...current, code: usesCodes ? current.code.trim() : '', title: current.title.trim() };
  const error = moduleSetupError(candidate, modules, sessions, usesCodes);
  if (error) return { module: null, error };
  if (candidate.colour === null) {
    candidate.colour = assignModuleColour(moduleLabel(candidate), modules.filter(item => item.id !== id && item.colour !== null));
  }
  return { module: candidate, error: null };
}

function hasValidTimes(session: SessionDraft): boolean {
  const { start, end } = session;
  return start !== null && end !== null && Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 1439 && start < end;
}
