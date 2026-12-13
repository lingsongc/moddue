// The open Handbook's task list and one task's details, refreshed whenever saved data changes.
import { useLocalQuery } from '../../data/localQueries';
import { taskRepository } from './data-access/taskStore';

export function useTaskList() {
  return useLocalQuery(['tasks'], taskRepository.list);
}

export function useTaskDetails(id: string) {
  return useLocalQuery(['task', id], () => taskRepository.load(id));
}
