// Loads the task list and its modules, retaining controls outside the query and discarding stale refresh results.
import { useEffect, useState } from 'react';
import { taskRepository } from './data-access/taskStore';
import type { TaskListData } from './data-access/taskRepository';

type TaskQuery = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; value: TaskListData };

export function useTaskList() {
  const [query, setQuery] = useState<TaskQuery>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let version = 0;
    const reload = async () => {
      const request = ++version;
      try {
        const value = await taskRepository.list();
        if (active && request === version) setQuery({ status: 'loaded', value });
      } catch {
        if (active && request === version) setQuery({ status: 'failed' });
      }
    };
    const unsubscribe = taskRepository.subscribe(() => { void reload(); });
    void reload();
    return () => { active = false; unsubscribe(); };
  }, [refresh]);
  return { query, retry: () => { setQuery({ status: 'loading' }); setRefresh(value => value + 1); } };
}
