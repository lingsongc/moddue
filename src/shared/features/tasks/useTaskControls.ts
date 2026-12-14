// Page-wide task filters and sort rules, kept outside status-tab panels, over every task and event or one module's.
import { useState } from 'react';
import { useNow } from '../../time/useNow';
import { useTaskList } from './useTaskList';
import { useEducationLevel } from '../handbooks/academicTerminology';
import { taskCategoriesFor } from './domain/task';
import { selectTasks, type TaskSort, type TaskTab } from './taskList';

/** `onlyModule` limits the list to one module's tasks and events, or to General's when null. */
export function useTaskControls(onlyModule?: string | null) {
  const educationLevel = useEducationLevel();
  const { query, retry } = useTaskList();
  const now = useNow();
  const [tab, setTab] = useState<TaskTab>('all');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [sort, setSort] = useState<TaskSort>('date');
  const [reversed, setReversed] = useState(false);
  const all = query.status === 'loaded' ? query.value : { tasks: [], events: [], modules: [] };
  const data = onlyModule === undefined ? all : { modules: all.modules,
    tasks: all.tasks.filter(task => task.record.moduleId === onlyModule), events: all.events.filter(event => event.record.moduleId === onlyModule) };
  const selectedModules = moduleIds.filter(id => id === 'general' || data.modules.some(module => module.id === id));
  const availableCategories = new Set<string>([...taskCategoriesFor(educationLevel).map(category => category.id), 'event']);
  const selectedCategories = categoryIds.filter(id => availableCategories.has(id));
  const place = { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const entries = selectTasks(data, { tab, moduleIds: selectedModules, categoryIds: selectedCategories, sort, reversed, ongoing: true }, place);
  // Pending and ongoing tasks, and events that haven't ended, whatever the filters show.
  const unfinished = data.tasks.length + data.events.length
    - selectTasks(data, { tab: 'done', moduleIds: [], categoryIds: [], sort, reversed, ongoing: true }, place).length;
  return { query, retry, data, entries, unfinished, now, tab, setTab, educationLevel, moduleIds: selectedModules, setModuleIds, categoryIds: selectedCategories, setCategoryIds, sort, setSort, reversed, setReversed };
}
