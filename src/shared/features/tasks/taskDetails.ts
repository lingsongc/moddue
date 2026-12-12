// Task detail values in the viewer's timezone and focus return to the current task list.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { taskCategories, taskStatusLabels, type TaskRecord } from './domain/task';

export function taskDetailValues(task: TaskRecord, module: ModuleRecord | undefined, timeZone: string, moduleTerm = 'Module') {
  return {
    title: task.title,
    module: task.moduleId === null ? 'General' : module ? [module.code, module.name].filter(Boolean).join(' · ') || moduleTerm : `Unavailable ${moduleTerm.toLowerCase()}`,
    type: taskCategories.find(category => category.id === task.category)?.label ?? task.category,
    status: taskStatusLabels[task.status],
    deadline: task.deadline ? new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date(task.deadline.instant)) : 'No deadline',
  };
}

export function restoreTaskDetailsFocus(container: HTMLElement | null, taskId: string | null) {
  const row = [...container?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []]
    .find(element => element.dataset.taskId === taskId);
  const target = row?.querySelector<HTMLElement>('[data-row-trigger]')
    ?? container?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  target?.focus();
}
