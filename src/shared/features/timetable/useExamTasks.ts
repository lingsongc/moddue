// The open Handbook's saved tasks, refreshed whenever saved data changes, for the exam blocks in the weekly timetable.
import { useTaskList } from '../entries/useTaskList';
import type { TaskRecord } from '../tasks/domain/task';

export function useExamTasks(): TaskRecord[] {
  const { query } = useTaskList();
  return query.status === 'loaded' ? query.value.tasks.map(task => task.record) : [];
}
