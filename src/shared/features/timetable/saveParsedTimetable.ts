// Describes what a parsed timetable would add to the open Handbook's timetable, and saves it. Modules match the saved ones
// by code (by title at secondary school and JC) and classes already saved are skipped, so a repeat adds nothing, and a
// class whose details changed is added beside the old one rather than replacing it. A module that can't be saved as read,
// such as a university module with no code, is returned for review in the Manual timetable editor instead.
import type { ModuleSave, SavedTimetable } from '../academic/data-access/academicRepository';
import { classTypeOf } from './classTypes';
import { importParsingDraft, withoutModules, type ImportedTimetable } from './importParsingDraft';
import type { ParsingDraft } from './parsingDraft';
import { completeModuleDraft, usesModuleCodes, type ModuleDraft } from './timetableDraft';
import { canonicalTimeZone, moduleToRecord, recordToModule, sessionToSlot, slotToSession } from './timetableRecords';

type DraftModule = ParsingDraft['modules'][number];
export type ImportRow = { title: string; counts: string; note: string };

const defaultTimeZone = 'Asia/Singapore';

const pluralOf = (type: string) => /(s|x|ch|sh)$/i.test(type) ? `${type}es` : `${type}s`;

function moduleTitle({ code, name }: DraftModule): string {
  return code && name ? `${code} · ${name}` : code ?? name ?? 'Unnamed module';
}

// "2 Lectures, 1 Tutorial": the module's classes counted by type, using the school's own type names where they match.
function classCounts(module: DraftModule, level: string, institution: string | null): string {
  if (!module.slots.length) return 'No classes';
  const counts = new Map<string, number>();
  for (const slot of module.slots) {
    const type = classTypeOf(slot.sessionType ?? '', level, institution) || 'Class';
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => `${count} ${count === 1 ? type : pluralOf(type)}`).join(', ');
}

function drafts(timetable: SavedTimetable) {
  return { modules: timetable.modules.map(({ record }) => recordToModule(record)), sessions: timetable.slots.map(({ record }) => slotToSession(record)) };
}

function noteFor(module: DraftModule, result: ImportedTimetable): string {
  const entry = Object.entries(result.sources).find(([, sources]) => sources.includes(module));
  if (!entry) return 'Already in your timetable';
  const [id] = entry;
  if (result.modules.some(item => item.id === id)) return 'New';
  const added = result.sessions.filter(item => item.moduleId === id).length;
  return `Adds ${added} new ${added === 1 ? 'class' : 'classes'}`;
}

export function describeImport(timetable: SavedTimetable, draft: ParsingDraft): ImportRow[] {
  const level = timetable.handbook.educationLevel;
  const institution = timetable.handbook.institution ?? null;
  const result = importParsingDraft(draft, { level, institution, ...drafts(timetable) });
  const needsCode = (module: DraftModule) => usesModuleCodes(level) && !module.code?.trim();
  return draft.modules.map(module => ({
    title: moduleTitle(module), counts: classCounts(module, level, institution), note: needsCode(module) ? 'Needs a code' : noteFor(module, result),
  }));
}

// Saves every module that can be saved as read, one at a time, and returns the rest of the draft, if any.
export async function saveParsedTimetable(
  timetable: SavedTimetable, draft: ParsingDraft, save: (input: ModuleSave) => Promise<unknown>,
): Promise<{ left: ParsingDraft | null }> {
  const level = timetable.handbook.educationLevel;
  const existing = drafts(timetable);
  const result = importParsingDraft(draft, { level, institution: timetable.handbook.institution ?? null, ...existing });
  const usesCodes = usesModuleCodes(level);
  let modules: ModuleDraft[] = [...existing.modules, ...result.modules];
  const sessions = [...existing.sessions, ...result.sessions];
  const timezone = canonicalTimeZone(timetable.slots[0]?.record.timezone ?? defaultTimeZone) ?? defaultTimeZone;
  const scope = { appDataId: timetable.handbook.appDataId, handbookId: timetable.handbook.id, timetableId: timetable.timetable.id, timezone };
  const unsaved: DraftModule[] = [];

  for (const id of result.reviewIds) {
    const completed = completeModuleDraft(id, modules, sessions, usesCodes);
    if (completed.error !== null) { unsaved.push(...result.sources[id]); continue; }
    modules = modules.map(item => item.id === id ? completed.module : item);
    const saved = timetable.modules.find(item => item.record.id === id);
    const record = moduleToRecord(completed.module, scope);
    await save({
      module: saved ?? record,
      slots: sessions.filter(item => item.moduleId === id).map(session => {
        const slot = sessionToSlot(session, scope);
        const savedSlot = timetable.slots.find(item => item.record.id === session.id);
        return savedSlot ? { ...savedSlot, record: slot } : slot;
      }),
      removedSlots: [],
    });
  }
  return { left: unsaved.length ? { ...withoutModules(draft, draft.modules.filter(item => !unsaved.includes(item))), modules: unsaved } : null };
}
