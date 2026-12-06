import type { TaskRecord } from '../../src/shared/features/tasks/domain/task';

export const task: TaskRecord = {
  schemaVersion: 1, id: 'task-a', appDataId: 'workspace-a', moduleId: null,
  title: 'Read chapter', category: 'assignment', status: 'pending', deadline: null,
};

export const deadlineA = {
  instant: '2026-12-05T15:59:00Z', originalTimezone: 'Asia/Singapore',
  enteredDate: '2026-12-05', enteredTime: '23:59',
};
export const deadlineB = {
  instant: '2026-12-07T09:00:00Z', originalTimezone: 'Europe/London',
  enteredDate: '2026-12-07', enteredTime: '09:00',
};
