import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectTasks, type TaskListRules } from '../../src/shared/features/tasks/taskList';
import type { ListedTask, TaskListData } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createDeadline, type TaskStatus } from '../../src/shared/features/tasks/domain/task';

const rules: TaskListRules = { tab: 'all', moduleIds: [], sort: 'date', reversed: false, ongoing: true };
const item = (id: string, day: string | null, moduleId: string | null = null, status: TaskStatus = 'pending'): ListedTask => ({
  createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id, title: id, moduleId, status, category: 'assignment',
    deadline: day ? createDeadline(day, '23:59', 'Asia/Singapore') : null },
});
const data: TaskListData = {
  modules: [
    { schemaVersion: 1, appDataId: 'data', id: 'cs', handbookId: 'h', code: 'CS2040S', name: null, colour: 'sky' },
    { schemaVersion: 1, appDataId: 'data', id: 'ma', handbookId: 'h', code: 'MA1521', name: null, colour: 'rose' },
  ],
  tasks: [item('Undated', null), item('Later', '2026-12-14', 'ma', 'done'), item('Earlier', '2026-12-12', 'cs'),
    item('Ongoing', '2026-12-13', 'cs', 'ongoing')],
};
const ids = (options: Partial<TaskListRules> = {}) => selectTasks(data, { ...rules, ...options }).map(task => task.record.id);

test('deadline sorting reverses dated tasks while keeping undated tasks last', () => {
  assert.deepEqual(ids(), ['Earlier', 'Ongoing', 'Later', 'Undated']);
  assert.deepEqual(ids({ reversed: true }), ['Later', 'Ongoing', 'Earlier', 'Undated']);
});
test('one module filter and sort apply when switching status tabs', () => {
  assert.deepEqual(ids({ moduleIds: ['cs'], sort: 'name' }), ['Earlier', 'Ongoing']);
  assert.deepEqual(ids({ moduleIds: ['cs'], sort: 'name', tab: 'pending' }), ['Earlier']);
  assert.deepEqual(ids({ moduleIds: ['cs'], sort: 'name', tab: 'ongoing' }), ['Ongoing']);
  assert.deepEqual(ids({ moduleIds: ['cs'], sort: 'name', tab: 'done' }), []);
  assert.deepEqual(ids({ moduleIds: ['general'] }), ['Undated']);
});

test('multiple module filters combine as alternatives, including General, and clearing shows all', () => {
  assert.deepEqual(ids({ moduleIds: ['cs', 'ma'] }), ['Earlier', 'Ongoing', 'Later']);
  assert.deepEqual(ids({ moduleIds: ['cs', 'general'] }), ['Earlier', 'Ongoing', 'Undated']);
  assert.deepEqual(ids({ moduleIds: [] }), ['Earlier', 'Ongoing', 'Later', 'Undated']);
  assert.deepEqual(ids({ moduleIds: ['cs', 'ma'], tab: 'done' }), ['Later']);
});
test('module sorting leaves General last in both directions and orders each module by deadline', () => {
  assert.deepEqual(ids({ sort: 'module' }), ['Earlier', 'Ongoing', 'Later', 'Undated']);
  assert.deepEqual(ids({ sort: 'module', reversed: true }), ['Later', 'Earlier', 'Ongoing', 'Undated']);
});
test('hiding Ongoing projects those tasks under Pending without changing stored status', () => {
  assert.deepEqual(ids({ tab: 'pending', ongoing: false }), ['Earlier', 'Ongoing', 'Undated']);
  assert.equal(data.tasks[3].record.status, 'ongoing');
});
test('ties use names, creation order and stable IDs regardless of input order', () => {
  const tasks = [item('b', '2026-12-12'), item('a', '2026-12-12'), item('c', '2026-12-12')];
  tasks.forEach(task => { task.record.title = 'Same'; });
  tasks[2].createdAt = 0;
  const selected = selectTasks({ modules: [], tasks }, rules).map(task => task.record.id);
  assert.deepEqual(selected, ['c', 'a', 'b']);
  assert.deepEqual(selectTasks({ modules: [], tasks: [...tasks].reverse() }, rules).map(task => task.record.id), selected);
});
