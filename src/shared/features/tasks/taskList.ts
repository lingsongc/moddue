// Pure task list filtering and stable ordering shared by both views.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import type { ListedTask, TaskListData } from './data-access/taskRepository';
import type { TaskStatus } from './domain/task';

export type TaskTab = 'all' | TaskStatus;
export type TaskSort = 'name' | 'module' | 'date';
export type TaskListRules = { tab: TaskTab; moduleIds: readonly string[]; sort: TaskSort; reversed: boolean; ongoing: boolean };

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function selectTasks(data: TaskListData, rules: TaskListRules): ListedTask[] {
  const modules = new Map(data.modules.map(module => [module.id, module]));
  const direction = rules.reversed ? -1 : 1;
  return data.tasks.filter(({ record }) => {
    const status = !rules.ongoing && record.status === 'ongoing' ? 'pending' : record.status;
    return (rules.tab === 'all' || rules.tab === status)
      && (rules.moduleIds.length === 0 || rules.moduleIds.includes(record.moduleId ?? 'general'));
  }).sort((left, right) => {
    const a = left.record, b = right.record;
    const names = () => collator.compare(a.title, b.title);
    let order = 0;
    if (rules.sort === 'name') order = names() * direction;
    if (rules.sort === 'date') order = deadlineOrder(left, right, direction) || names();
    if (rules.sort === 'module') {
      if ((a.moduleId === null) !== (b.moduleId === null)) return a.moduleId === null ? 1 : -1;
      const moduleOrder = collator.compare(moduleLabel(a.moduleId ? modules.get(a.moduleId) : undefined),
        moduleLabel(b.moduleId ? modules.get(b.moduleId) : undefined));
      order = moduleOrder * direction || deadlineOrder(left, right, 1) || names();
    }
    return order || left.createdAt - right.createdAt || a.id.localeCompare(b.id);
  });
}

export function moduleLabel(module: ModuleRecord | undefined): string {
  return module?.code ?? module?.name ?? 'General';
}

function deadlineOrder(a: ListedTask, b: ListedTask, direction: number): number {
  const left = a.record.deadline, right = b.record.deadline;
  if (!left || !right) return left ? -1 : right ? 1 : 0;
  return (Date.parse(left.instant) - Date.parse(right.instant)) * direction;
}
