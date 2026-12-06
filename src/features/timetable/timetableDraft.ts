// Page-local timetable draft types and validation, independent of storage and calendar calculation.
export type ModuleDraft = { id: string; code: string; title: string; colour: string };
export type SessionDraft = {
  id: string; moduleId: string; day: string; start: number; end: number;
  location: string; type: string; group: string;
};
export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const moduleColours = [
  { id: 'info', label: 'Blue' }, { id: 'success', label: 'Green' },
  { id: 'warning', label: 'Amber' }, { id: 'error', label: 'Rose' },
];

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
  if (!Number.isInteger(candidate.start) || !Number.isInteger(candidate.end) || candidate.start < 0 ||
    candidate.end > 1439 || candidate.start >= candidate.end) return 'End time must be after start time on the same day.';
  if (sessions.some(item => item.id !== candidate.id && item.moduleId === candidate.moduleId &&
    item.day === candidate.day && item.start === candidate.start && item.end === candidate.end &&
    item.location.trim() === candidate.location.trim() && item.type === candidate.type && item.group.trim() === candidate.group.trim())) {
    return 'This class is already in the timetable.';
  }
  return null;
}

export function hasOverlaps(sessions: SessionDraft[]): boolean {
  return sessions.some((item, index) => sessions.slice(index + 1).some(other =>
    item.day === other.day && item.start < other.end && other.start < item.end));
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
