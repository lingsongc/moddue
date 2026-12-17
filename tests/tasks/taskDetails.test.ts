import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline, type TaskRecord } from '../../src/shared/features/tasks/domain/task';
import { restoreTaskDetailsFocus, taskDetailValues } from '../../src/shared/features/tasks/taskDetails';

const task: TaskRecord = { schemaVersion: 1, appDataId: 'data', id: 'task', title: 'Prepare the full presentation outline and discussion questions',
  moduleId: 'module', category: 'assignment', status: 'ongoing', deadline: createDeadline('2026-12-13', '00:30', 'Asia/Singapore') };
const module = { schemaVersion: 1 as const, appDataId: 'data', id: 'module', handbookId: 'handbook', code: 'CS2040S', name: 'Algorithms', colour: 'sky' };

test('task details retain the full title and label the module and type', () => {
  const values = taskDetailValues(task, module, 'Asia/Singapore');
  assert.equal(values.title, task.title);
  assert.equal(values.module, 'CS2040S · Algorithms');
  assert.equal(values.type, 'Assignment');
});

test('detail module labels omit missing code or name without leaving a separator', () => {
  assert.equal(taskDetailValues(task, { ...module, name: null }, 'UTC').module, 'CS2040S');
  assert.equal(taskDetailValues(task, { ...module, code: null }, 'UTC').module, 'Algorithms');
  assert.equal(taskDetailValues(task, undefined, 'UTC', 'Class').module, 'Unavailable class');
});

test('detail deadlines follow the viewer timezone and preserve the stored instant and origin', () => {
  const before = JSON.stringify(task);
  const local = taskDetailValues(task, module, 'Asia/Singapore');
  const utc = taskDetailValues(task, module, 'UTC');
  assert.match(local.deadline, /13 Dec 2026/);
  assert.match(local.deadline, /00:30/);
  assert.match(utc.deadline, /12 Dec 2026/);
  assert.match(utc.deadline, /16:30/);
  assert.doesNotMatch(local.deadline, /Singapore|GMT|UTC/);
  assert.equal(JSON.stringify(task), before);
});

test('undated General tasks and imported categories have useful detail labels', () => {
  const values = taskDetailValues({ ...task, moduleId: null, deadline: null, category: 'project', status: 'done' }, undefined, 'UTC');
  assert.equal(values.module, 'General');
  assert.equal(values.deadline, 'No deadline');
  assert.equal(values.type, 'project');
  assert.equal(taskDetailValues(task, undefined, 'UTC').module, 'Unavailable module');
});

test('an exam that ends on another day where the viewer is keeps its end date', () => {
  const exam = { ...task, category: 'exam', start: createDeadline('2026-12-13', '09:00', 'Asia/Singapore'), deadline: createDeadline('2026-12-13', '11:00', 'Asia/Singapore') };
  assert.match(taskDetailValues(exam, module, 'America/Noronha').deadline, /12 Dec 2026, 23:00–Sun, 13 Dec 2026, 01:00$/);
});

test('details have a description only when the task does', () => {
  assert.equal(taskDetailValues(task, module, 'UTC').description, null);
  assert.equal(taskDetailValues({ ...task, description: null }, module, 'UTC').description, null);
  assert.equal(taskDetailValues({ ...task, description: 'Bring slides' }, module, 'UTC').description, 'Bring slides');
});

test('closing details after editing focuses the recreated row for the same task', () => {
  let focused = '';
  const row = { dataset: { taskId: 'task' }, querySelector: () => ({ focus: () => { focused = 'new row'; } }) };
  const container = {
    querySelectorAll: () => [
      { dataset: { taskId: 'other' }, querySelector: () => ({ focus: () => { focused = 'other row'; } }) }, row,
    ],
    querySelector: () => ({ focus: () => { focused = 'tab'; } }),
  } as unknown as HTMLElement;
  restoreTaskDetailsFocus(container, 'task');
  assert.equal(focused, 'new row');
});

test('closing details focuses the selected tab when its task is filtered out or deleted', () => {
  let focused = false;
  const container = { querySelectorAll: () => [], querySelector: () => ({ focus: () => { focused = true; } }) } as unknown as HTMLElement;
  restoreTaskDetailsFocus(container, 'missing');
  assert.equal(focused, true);
  assert.doesNotThrow(() => restoreTaskDetailsFocus(null, 'missing'));
});

test('an exam with a start shows its date with the start and end time', () => {
  const exam: TaskRecord = { ...task, category: 'exam', start: createDeadline('2026-11-25', '09:00', 'Asia/Singapore'), deadline: createDeadline('2026-11-25', '11:00', 'Asia/Singapore') };
  const values = taskDetailValues(exam, module, 'Asia/Singapore');
  assert.match(values.deadline, /25 Nov 2026, 09:00.11:00/);
  assert.equal(values.deadlineLabel, 'Time');
  assert.equal(taskDetailValues(task, module, 'Asia/Singapore').deadlineLabel, 'Deadline');
});
