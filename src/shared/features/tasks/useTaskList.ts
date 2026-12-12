// Reactive task list and detail queries, with retry and stale refresh results discarded.
import { useCallback, useEffect, useState } from 'react';
import { taskRepository } from './data-access/taskStore';
import type { TaskListData } from './data-access/taskRepository';

type TaskQuery<T> = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; value: T };

export function useTaskList() {
  return useTaskQuery<TaskListData>(taskRepository.list);
}

export function useTaskDetails(id: string) {
  const load = useCallback(() => taskRepository.load(id), [id]);
  return useTaskQuery(load);
}

function useTaskQuery<T>(load: () => Promise<T>) {
  const [query, setQuery] = useState<TaskQuery<T>>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let version = 0;
    const reload = async () => {
      const request = ++version;
      try {
        const value = await load();
        if (active && request === version) setQuery({ status: 'loaded', value });
      } catch {
        if (active && request === version) setQuery({ status: 'failed' });
      }
    };
    const unsubscribe = taskRepository.subscribe(() => { void reload(); });
    void reload();
    return () => { active = false; unsubscribe(); };
  }, [load, refresh]);
  return { query, retry: () => { setQuery({ status: 'loading' }); setRefresh(value => value + 1); } };
}
