// The open Handbook's tasks and events, and one task's or event's details, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { eventRepository } from '../events/data-access/eventStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import type { EditableEvent } from '../events/data-access/eventRepository';
import type { EditableTask } from '../tasks/data-access/taskRepository';
import type { EntryRef } from './taskActions';
import type { EntryListData } from './taskList';

async function loadEntries(): Promise<EntryListData> {
  const [{ tasks, modules }, { events }] = await Promise.all([taskRepository.list(), eventRepository.list()]);
  return { tasks, events, modules };
}

export function useTaskList() {
  return useLocalQuery(['tasks'], loadEntries);
}

/** Either kind's details, read through the same query as its own details. */
export function useEntryDetails({ kind, id }: EntryRef) {
  return useLocalQuery<EditableTask | EditableEvent | null>([kind, id], () => kind === 'task' ? taskRepository.load(id) : eventRepository.load(id));
}

export function useTaskDetails(id: string) {
  return useLocalQuery(['task', id], () => taskRepository.load(id));
}

export function useEventDetails(id: string) {
  return useLocalQuery(['event', id], () => eventRepository.load(id));
}
