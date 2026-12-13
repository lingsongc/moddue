// Page-wide task filters and sort rules, kept outside status-tab panels.
import { useState } from 'react';
import { useNow } from '../../time/useNow';
import { useTaskList } from './useTaskList';
import { useEducationLevel } from '../handbooks/academicTerminology';
import { taskCategoriesFor } from './domain/task';
import { selectTasks, type TaskSort, type TaskTab } from './taskList';

export function useTaskControls() {
  const educationLevel = useEducationLevel();
  const { query, retry } = useTaskList();
  const now = useNow();
  const [tab, setTab] = useState<TaskTab>('all');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [sort, setSort] = useState<TaskSort>('date');
  const [reversed, setReversed] = useState(false);
  const data = query.status === 'loaded' ? query.value : { tasks: [], events: [], modules: [] };
  const selectedModules = moduleIds.filter(id => id === 'general' || data.modules.some(module => module.id === id));
  const availableCategories = new Set<string>([...taskCategoriesFor(educationLevel).map(category => category.id), 'event']);
  const selectedCategories = categoryIds.filter(id => availableCategories.has(id));
  const entries = selectTasks(data, { tab, moduleIds: selectedModules, categoryIds: selectedCategories, sort, reversed, ongoing: true },
    { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  return { query, retry, data, entries, now, tab, setTab, educationLevel, moduleIds: selectedModules, setModuleIds, categoryIds: selectedCategories, setCategoryIds, sort, setSort, reversed, setReversed };
}
