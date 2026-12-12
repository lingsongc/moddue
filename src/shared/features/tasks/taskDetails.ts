// Readable task detail values, using the viewer's timezone without exposing a timezone line.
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
