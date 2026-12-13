// The open Handbook's tasks and events, and one task's or event's details, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { eventRepository } from '../events/data-access/eventStore';
import { taskRepository } from './data-access/taskStore';
import type { EntryListData } from './taskList';

async function loadEntries(): Promise<EntryListData> {
  const [{ tasks, modules }, { events }] = await Promise.all([taskRepository.list(), eventRepository.list()]);
  return { tasks, events, modules };
}

export function useTaskList() {
  return useLocalQuery(['tasks'], loadEntries);
}

export function useTaskDetails(id: string) {
  return useLocalQuery(['task', id], () => taskRepository.load(id));
}

export function useEventDetails(id: string) {
  return useLocalQuery(['event', id], () => eventRepository.load(id));
}
