// The choices in Link to…: the open Handbook's tasks, events and notes, those in the file's own module first, then the rest
// by title, each with its module and kind.
import type { EntryListData } from '../entries/taskList';
import { moduleLabel } from '../entries/taskList';
import { noteTitle, type NoteRecord } from '../notes/domain/note';
import type { LinkSource } from './domain/contentLink';

export type ChecklistItem = { id: string; label: string; detail: string };
export type LinkChoice = ChecklistItem & { source: LinkSource };

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const kinds = { task: 'Task', event: 'Event', note: 'Note' };

export function linkChoices(data: EntryListData, notes: readonly NoteRecord[], fileModuleId: string | null): LinkChoice[] {
  const modules = new Map(data.modules.map(module => [module.id, module]));
  const entries = [
    ...data.tasks.map(({ record }) => ({ type: 'task' as const, title: record.title, record })),
    ...data.events.map(({ record }) => ({ type: 'event' as const, title: record.title, record })),
    ...notes.filter(note => note.moduleId === null || modules.has(note.moduleId)).map(record => ({ type: 'note' as const, title: noteTitle(record), record })),
  ];
  return entries
    .map(({ type, title, record }) => ({ own: record.moduleId === fileModuleId, choice: {
      id: `${type}:${record.id}`, label: title, source: { type, id: record.id },
      detail: `${moduleLabel(record.moduleId ? modules.get(record.moduleId) : undefined)} · ${kinds[type]}`,
    } }))
    .sort((a, b) => Number(b.own) - Number(a.own) || collator.compare(a.choice.label, b.choice.label) || a.choice.id.localeCompare(b.choice.id))
    .map(({ choice }) => choice);
}
