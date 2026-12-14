// Page-wide task filters and sort rules, kept outside status-tab panels, over every task and event or one module's.
import { useState } from 'react';
import { useNow } from '../../time/useNow';
import { useTaskList } from './useTaskList';
import { useOngoingStatus } from '../../shell/ongoingPreference';
import { useEducationLevel } from '../handbooks/academicTerminology';
import { entryTypeOptions, generalModuleOption } from './entryOptions';
import { selectTasks, type TaskSort, type TaskTab } from './taskList';

/** `onlyModule` limits the list to one module's tasks and events, or to General's when null. */
export function useTaskControls(onlyModule?: string | null) {
  const educationLevel = useEducationLevel();
  const { query, retry } = useTaskList();
  const now = useNow();
  const ongoing = useOngoingStatus();
  const [chosenTab, setTab] = useState<TaskTab>('all');
  // Another browser tab can turn Ongoing off while its tab is selected here.
  const tab = !ongoing && chosenTab === 'ongoing' ? 'pending' : chosenTab;
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [sort, setSort] = useState<TaskSort>('date');
  const [reversed, setReversed] = useState(false);
  const all = query.status === 'loaded' ? query.value : { tasks: [], events: [], modules: [] };
  const data = onlyModule === undefined ? all : { modules: all.modules,
    tasks: all.tasks.filter(task => task.record.moduleId === onlyModule), events: all.events.filter(event => event.record.moduleId === onlyModule) };
  const selectedModules = moduleIds.filter(id => id === generalModuleOption.id || data.modules.some(module => module.id === id));
  const availableCategories = new Set<string>(entryTypeOptions(educationLevel).map(option => option.id));
  const selectedCategories = categoryIds.filter(id => availableCategories.has(id));
  const place = { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const entries = selectTasks(data, { tab, moduleIds: selectedModules, categoryIds: selectedCategories, sort, reversed, ongoing }, place);
  return { query, retry, data, entries, now, ongoing, tab, setTab, educationLevel, moduleIds: selectedModules, setModuleIds, categoryIds: selectedCategories, setCategoryIds, sort, setSort, reversed, setReversed };
}
