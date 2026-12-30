// Converts between the Manual timetable editor's drafts and stored module and slot records. Blank text is stored as null,
// a class's weeks are stored as its week pattern (every week when none is given), and timezones are stored in their
// canonical spelling.
import type { ModuleRecord, SlotRecord } from '../academic/domain/academicRecords';
import type { ModuleDraft, ClassDraft } from './timetableDraft';
import { clockToMinutes, minutesToClock } from '../../time/clockTime';

type Scope = { appDataId: string; handbookId: string; timetableId: string; timezone: string };
const weekdayCodes: Record<string, SlotRecord['weekday']> = {
  monday: 'MON', tuesday: 'TUE', wednesday: 'WED', thursday: 'THU', friday: 'FRI', saturday: 'SAT', sunday: 'SUN',
};

// The canonical IANA name for a timezone the user typed, such as Asia/Singapore for asia/singapore; null if unknown.
export function canonicalTimeZone(value: string): string | null {
  if (!value.trim()) return null;
  try { return new Intl.DateTimeFormat('en', { timeZone: value.trim() }).resolvedOptions().timeZone; }
  catch { return null; }
}

export function moduleToRecord(module: ModuleDraft, scope: Scope): ModuleRecord {
  return { schemaVersion: 1, id: module.id, appDataId: scope.appDataId, handbookId: scope.handbookId,
    code: textOrNull(module.code), name: textOrNull(module.title), colour: module.colour };
}

// A saved module with its code, title and colour replaced by an edited draft's.
export function withModuleDetails(record: ModuleRecord, module: ModuleDraft): ModuleRecord {
  return { ...record, code: textOrNull(module.code), name: textOrNull(module.title), colour: module.colour };
}

export function recordToModule(record: ModuleRecord): ModuleDraft {
  return { id: record.id, code: record.code ?? '', title: record.name ?? '', colour: record.colour };
}

export function classToSlot(classDraft: ClassDraft, scope: Scope): SlotRecord {
  return {
    schemaVersion: 1, id: classDraft.id, appDataId: scope.appDataId, timetableId: scope.timetableId, moduleId: classDraft.moduleId,
    weekday: weekdayCodes[classDraft.day], startTime: minutesToClock(classDraft.start!), endTime: minutesToClock(classDraft.end!), timezone: scope.timezone,
    location: textOrNull(classDraft.location), classType: textOrNull(classDraft.type), classNumber: textOrNull(classDraft.group), weekPattern: classDraft.weeks ?? { kind: 'all' },
  };
}

export function slotToClass(slot: SlotRecord): ClassDraft {
  const day = Object.keys(weekdayCodes).find(key => weekdayCodes[key] === slot.weekday)!;
  return { id: slot.id, moduleId: slot.moduleId, day, start: clockToMinutes(slot.startTime), end: clockToMinutes(slot.endTime),
    location: slot.location ?? '', type: slot.classType ?? '', group: slot.classNumber ?? '', weeks: slot.weekPattern ?? { kind: 'all' } };
}

function textOrNull(text: string): string | null {
  return text.trim() ? text.trim() : null;
}

export type TimetableContent = { status: 'no-handbook' } | { status: 'setup-incomplete' } | { status: 'empty' } | { status: 'ready'; modules: ModuleDraft[]; classes: ClassDraft[] };

// What the Timetable page shows for the open Handbook's saved timetable: locked until timetable setup is complete (a module
// is saved), then empty until a class is saved.
export function timetableContent(saved: { modules: { record: ModuleRecord }[]; slots: { record: SlotRecord }[] } | null): TimetableContent {
  if (!saved) return { status: 'no-handbook' };
  if (!saved.modules.length) return { status: 'setup-incomplete' };
  if (!saved.slots.length) return { status: 'empty' };
  return { status: 'ready', modules: saved.modules.map(({ record }) => recordToModule(record)), classes: saved.slots.map(({ record }) => slotToClass(record)) };
}
