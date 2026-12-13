// Page-wide task filters and sort rules, kept outside status-tab panels.
import { useState } from 'react';
import { useNow } from '../../time/useNow';
import { useTaskList } from './useTaskList';
import { selectTasks, type TaskSort, type TaskTab } from './taskList';

export function useTaskControls() {
  const { query, retry } = useTaskList();
  const now = useNow();
  const [tab, setTab] = useState<TaskTab>('all');
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [sort, setSort] = useState<TaskSort>('date');
  const [reversed, setReversed] = useState(false);
  const data = query.status === 'loaded' ? query.value : { tasks: [], events: [], modules: [] };
  const selectedModules = moduleIds.filter(id => id === 'general' || data.modules.some(module => module.id === id));
  const entries = selectTasks(data, { tab, moduleIds: selectedModules, sort, reversed, ongoing: true },
    { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  return { query, retry, data, entries, now, tab, setTab, moduleIds: selectedModules, setModuleIds, sort, setSort, reversed, setReversed };
}
