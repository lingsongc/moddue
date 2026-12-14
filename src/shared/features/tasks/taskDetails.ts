// Task detail values in the viewer's timezone and focus return to the current task list.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { formatShortMonth } from '../../time/shortMonths';
import { taskCategoryLabel, type TaskRecord } from './domain/task';

export function taskDetailValues(task: TaskRecord, module: ModuleRecord | undefined, timeZone: string, moduleTerm = 'Module') {
  return {
    title: task.title,
    module: moduleDetailLabel(task.moduleId, module, moduleTerm),
    type: taskCategoryLabel(task.category),
    deadline: task.deadline ? formatShortMonth(new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }), new Date(task.deadline.instant)) : 'No deadline',
    description: task.description || null,
  };
}

export function moduleDetailLabel(moduleId: string | null, module: ModuleRecord | undefined, moduleTerm: string): string {
  if (moduleId === null) return 'General';
  return module ? [module.code, module.name].filter(Boolean).join(' · ') || moduleTerm : `Unavailable ${moduleTerm.toLowerCase()}`;
}

export function restoreTaskDetailsFocus(container: HTMLElement | null, taskId: string | null) {
  const row = [...container?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []]
    .find(element => element.dataset.taskId === taskId);
  const target = row?.querySelector<HTMLElement>('[data-row-trigger]')
    ?? container?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  target?.focus();
}
