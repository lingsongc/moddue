// The choices in Link to…: the open Handbook's tasks and events, those in the file's own folder first, then the rest by
// title, each with its module and kind; and the search over them.
import type { EntryListData } from '../entries/taskList';
import { moduleLabel } from '../entries/taskList';
import type { LinkSource } from './domain/contentLink';

export type ChecklistItem = { id: string; label: string; detail: string };
export type LinkChoice = ChecklistItem & { source: LinkSource };

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function linkChoices(data: EntryListData, fileModuleId: string | null): LinkChoice[] {
  const modules = new Map(data.modules.map(module => [module.id, module]));
  const entries = [
    ...data.tasks.map(({ record }) => ({ type: 'task' as const, record })),
    ...data.events.map(({ record }) => ({ type: 'event' as const, record })),
  ];
  return entries
    .map(({ type, record }) => ({ own: record.moduleId === fileModuleId, choice: {
      id: `${type}:${record.id}`, label: record.title, source: { type, id: record.id },
      detail: `${moduleLabel(record.moduleId ? modules.get(record.moduleId) : undefined)} · ${type === 'task' ? 'Task' : 'Event'}`,
    } }))
    .sort((a, b) => Number(b.own) - Number(a.own) || collator.compare(a.choice.label, b.choice.label) || a.choice.id.localeCompare(b.choice.id))
    .map(({ choice }) => choice);
}
