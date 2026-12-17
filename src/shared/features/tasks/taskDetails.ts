// Task detail values in the viewer's timezone and focus return to the current task list.
import type { ModuleRecord } from '../academic/domain/academicRecords';
import { formatShortMonth } from '../../time/shortMonths';
import { taskCategoryLabel, type Deadline, type TaskRecord } from './domain/task';

export function taskDetailValues(task: TaskRecord, module: ModuleRecord | undefined, timeZone: string, moduleTerm = 'Module') {
  return {
    title: task.title,
    module: moduleDetailLabel(task.moduleId, module, moduleTerm),
    type: taskCategoryLabel(task.category),
    deadlineLabel: task.start ? 'Time' : 'Deadline',
    deadline: task.start ? examTimeText(task.start, task.deadline, timeZone) : deadlineText(task.deadline, timeZone),
    description: task.description || null,
  };
}

export function deadlineText(deadline: Deadline | null, timeZone: string): string {
  return deadline ? formatShortMonth(new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }), new Date(deadline.instant)) : 'No deadline';
}

/** An exam's date with its start and end, such as "Wed 25 Nov 2026, 09:00–11:00"; an end on another day keeps its date. */
function examTimeText(start: Deadline, end: Deadline | null, timeZone: string): string {
  const startText = deadlineText(start, timeZone);
  if (!end) return startText;
  const dayOf = (deadline: Deadline) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(deadline.instant));
  const endText = dayOf(start) === dayOf(end)
    ? new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(end.instant))
    : deadlineText(end, timeZone);
  return `${startText}–${endText}`;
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
