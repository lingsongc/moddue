import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline, type TaskRecord } from '../../src/shared/features/tasks/domain/task';
import { taskDetailValues } from '../../src/shared/features/tasks/taskDetails';

const task: TaskRecord = { schemaVersion: 1, appDataId: 'data', id: 'task', title: 'Prepare the full presentation outline and discussion questions',
  moduleId: 'module', category: 'assignment', status: 'ongoing', deadline: createDeadline('2026-12-13', '00:30', 'Asia/Singapore') };
const module = { schemaVersion: 1 as const, appDataId: 'data', id: 'module', handbookId: 'handbook', code: 'CS2040S', name: 'Algorithms', colour: 'sky' };

test('task details retain the full title and label the module, type and current status', () => {
  const values = taskDetailValues(task, module, 'Asia/Singapore');
  assert.equal(values.title, task.title);
  assert.equal(values.module, 'CS2040S · Algorithms');
  assert.equal(values.type, 'Assignment');
  assert.equal(values.status, 'Ongoing');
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
  assert.equal(values.status, 'Done');
  assert.equal(taskDetailValues(task, undefined, 'UTC').module, 'Unavailable module');
});
