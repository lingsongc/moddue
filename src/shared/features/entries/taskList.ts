// Pure filtering and stable ordering of tasks and events together, shared by both views. An event has no stored status, so
// its tab follows from the current time.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import type { ListedEvent } from '../events/data-access/eventRepository';
import { eventStart, eventStatus, type EventStatus } from '../events/eventDisplay';
import type { ListedTask } from '../tasks/data-access/taskRepository';
import type { TaskStatus } from '../tasks/domain/task';
import { eventTypeOption, generalModuleOption } from './entryOptions';

export type TaskTab = 'all' | TaskStatus;
export type TaskSort = 'name' | 'module' | 'date';
export type TaskListRules = { tab: TaskTab; moduleIds: readonly string[]; categoryIds: readonly string[]; sort: TaskSort; reversed: boolean; ongoing: boolean };

/** Tasks and events together; the kind says which record it holds. */
export type ListEntry = ({ kind: 'task' } & ListedTask) | ({ kind: 'event' } & ListedEvent);
export type EntryListData = { tasks: ListedTask[]; events: ListedEvent[]; modules: ModuleRecord[] };

const eventTabs: Record<EventStatus, TaskStatus> = { upcoming: 'pending', ongoing: 'ongoing', ended: 'done' };
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function selectTasks(data: EntryListData, rules: TaskListRules, { now, timeZone }: { now: Date; timeZone: string }): ListEntry[] {
  const modules = new Map(data.modules.map(module => [module.id, module]));
  const direction = rules.reversed ? -1 : 1;
  const entries: ListEntry[] = [...data.tasks.map(task => ({ kind: 'task' as const, ...task })), ...data.events.map(event => ({ kind: 'event' as const, ...event }))];
  const byDate = (left: ListEntry, right: ListEntry, order: number) => dateOrder(entryTime(left, timeZone), entryTime(right, timeZone), order);
  return entries.filter(entry => {
    const { record } = entry;
    const current = entry.kind === 'task' ? entry.record.status : eventTabs[eventStatus(entry.record.when, now, timeZone)];
    const status = !rules.ongoing && current === 'ongoing' ? 'pending' : current;
    return (rules.tab === 'all' || rules.tab === status)
      && (rules.categoryIds.length === 0 || rules.categoryIds.includes(entry.kind === 'event' ? eventTypeOption.id : entry.record.category))
      && (rules.moduleIds.length === 0 || rules.moduleIds.includes(record.moduleId ?? generalModuleOption.id));
  }).sort((left, right) => {
    const a = left.record, b = right.record;
    const names = () => collator.compare(a.title, b.title);
    let order = 0;
    if (rules.sort === 'name') order = names() * direction;
    if (rules.sort === 'date') order = byDate(left, right, direction) || names();
    if (rules.sort === 'module') {
      if ((a.moduleId === null) !== (b.moduleId === null)) return a.moduleId === null ? 1 : -1;
      const moduleOrder = collator.compare(moduleLabel(a.moduleId ? modules.get(a.moduleId) : undefined),
        moduleLabel(b.moduleId ? modules.get(b.moduleId) : undefined));
      order = moduleOrder * direction || byDate(left, right, 1) || names();
    }
    return order || left.createdAt - right.createdAt || a.id.localeCompare(b.id);
  });
}

/** Pending and ongoing tasks, and events that haven't ended. */
export function unfinishedCount(data: Pick<EntryListData, 'tasks' | 'events'>, { now, timeZone }: { now: Date; timeZone: string }): number {
  return data.tasks.filter(task => task.record.status !== 'done').length
    + data.events.filter(event => eventStatus(event.record.when, now, timeZone) !== 'ended').length;
}

export function moduleLabel(module: ModuleRecord | undefined): string {
  return module?.code ?? module?.name ?? 'General';
}

// A task is placed by its deadline and an event by its start.
function entryTime(entry: ListEntry, timeZone: string): number | null {
  if (entry.kind === 'event') return eventStart(entry.record.when, timeZone);
  return entry.record.deadline && Date.parse(entry.record.deadline.instant);
}

function dateOrder(left: number | null, right: number | null, direction: number): number {
  if (left === null || right === null) return left !== null ? -1 : right !== null ? 1 : 0;
  return (left - right) * direction;
}
