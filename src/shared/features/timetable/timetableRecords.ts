// Converts between the Manual timetable editor's drafts and stored module and slot records. Blank text is stored as null,
// and manual classes repeat every week.
import type { ModuleRecord, SlotRecord } from '../academic/domain/academicRecords';
import type { ModuleDraft, SessionDraft } from './timetableDraft';

type Scope = { appDataId: string; handbookId: string; timetableId: string; timezone: string };
const weekdayCodes: Record<string, SlotRecord['weekday']> = {
  monday: 'MON', tuesday: 'TUE', wednesday: 'WED', thursday: 'THU', friday: 'FRI', saturday: 'SAT', sunday: 'SUN',
};

export function moduleToRecord(module: ModuleDraft, scope: Scope): ModuleRecord {
  return { schemaVersion: 1, id: module.id, appDataId: scope.appDataId, handbookId: scope.handbookId,
    code: textOrNull(module.code), name: textOrNull(module.title), colour: module.colour };
}

export function recordToModule(record: ModuleRecord): ModuleDraft {
  return { id: record.id, code: record.code ?? '', title: record.name ?? '', colour: record.colour };
}

export function sessionToSlot(session: SessionDraft, scope: Scope): SlotRecord {
  return {
    schemaVersion: 1, id: session.id, appDataId: scope.appDataId, timetableId: scope.timetableId, moduleId: session.moduleId,
    weekday: weekdayCodes[session.day], startTime: clock(session.start!), endTime: clock(session.end!), timezone: scope.timezone,
    location: textOrNull(session.location), sessionType: textOrNull(session.type), classNumber: textOrNull(session.group), weekPattern: { kind: 'all' },
  };
}

export function slotToSession(slot: SlotRecord): SessionDraft {
  const day = Object.keys(weekdayCodes).find(key => weekdayCodes[key] === slot.weekday)!;
  return { id: slot.id, moduleId: slot.moduleId, day, start: minutes(slot.startTime), end: minutes(slot.endTime),
    location: slot.location ?? '', type: slot.sessionType ?? '', group: slot.classNumber ?? '' };
}

function textOrNull(text: string): string | null {
  return text.trim() ? text.trim() : null;
}

function clock(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function minutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export type TimetableContent = { status: 'no-handbook' } | { status: 'empty' } | { status: 'ready'; modules: ModuleDraft[]; sessions: SessionDraft[] };

// What the Timetable page shows for the open Handbook's saved timetable: it is empty until a class is saved.
export function timetableContent(saved: { modules: { record: ModuleRecord }[]; slots: { record: SlotRecord }[] } | null): TimetableContent {
  if (!saved) return { status: 'no-handbook' };
  if (!saved.slots.length) return { status: 'empty' };
  return { status: 'ready', modules: saved.modules.map(({ record }) => recordToModule(record)), sessions: saved.slots.map(({ record }) => slotToSession(record)) };
}
