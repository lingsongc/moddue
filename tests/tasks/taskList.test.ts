import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventWhen } from '../../src/shared/features/events/domain/event';
import { selectTasks, unfinishedCount, type EntryListData, type TaskListRules } from '../../src/shared/features/entries/taskList';
import type { ListedTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createDeadline, type TaskStatus } from '../../src/shared/features/tasks/domain/task';

const rules: TaskListRules = { tab: 'all', moduleIds: [], categoryIds: [], sort: 'date', reversed: false, ongoing: true };
const item = (id: string, day: string | null, moduleId: string | null = null, status: TaskStatus = 'pending'): ListedTask => ({
  createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id, title: id, moduleId, status, category: 'assignment',
    deadline: day ? createDeadline(day, '23:59', 'Asia/Singapore') : null },
});
const data: EntryListData = {
  events: [],
  modules: [
    { schemaVersion: 1, appDataId: 'data', id: 'cs', handbookId: 'h', code: 'CS2040S', name: null, colour: 'sky' },
    { schemaVersion: 1, appDataId: 'data', id: 'ma', handbookId: 'h', code: 'MA1521', name: null, colour: 'rose' },
  ],
  tasks: [item('Undated', null), item('Later', '2026-12-14', 'ma', 'done'), item('Earlier', '2026-12-12', 'cs'),
    item('Ongoing', '2026-12-13', 'cs', 'ongoing')],
};
const clock = { now: new Date('2026-12-01T00:00:00Z'), timeZone: 'Asia/Singapore' };
const ids = (options: Partial<TaskListRules> = {}) => selectTasks(data, { ...rules, ...options }, clock).map(task => task.record.id);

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
  const selected = selectTasks({ modules: [], events: [], tasks }, rules, clock).map(task => task.record.id);
  assert.deepEqual(selected, ['c', 'a', 'b']);
  assert.deepEqual(selectTasks({ modules: [], events: [], tasks: [...tasks].reverse() }, rules, clock).map(task => task.record.id), selected);
});

const event = (id: string, date: string, moduleId: string | null = null, times: [string, string] | null = ['14:00', '16:00']) => ({ createdAt: 1,
  record: { schemaVersion: 1 as const, appDataId: 'data', id, title: id, moduleId,
    when: createEventWhen({ startDate: date, endDate: date, startTime: times?.[0] ?? null, endTime: times?.[1] ?? null }, 'Asia/Singapore') } });

test('an event moves from Pending to Ongoing to Completed as time passes', () => {
  const tabs = (local: string, ongoing = true) => (['pending', 'ongoing', 'done'] as const).filter(tab =>
    selectTasks({ modules: [], tasks: [], events: [event('Talk', '2026-06-12')] }, { ...rules, tab, ongoing },
      { now: new Date(`${local}+08:00`), timeZone: 'Asia/Singapore' }).length);
  assert.deepEqual(tabs('2026-06-12T13:59:00'), ['pending']);
  assert.deepEqual(tabs('2026-06-12T14:00:00'), ['ongoing']);
  assert.deepEqual(tabs('2026-06-12T16:00:00'), ['done']);
  assert.deepEqual(tabs('2026-06-12T14:00:00', false), ['pending']);
});

test('events sort with tasks by their start, and follow the module filters', () => {
  const mixed = { ...data, events: [event('Visit', '2026-12-13', 'cs'), event('Fair', '2026-12-13', null, null)] };
  const select = (options: Partial<TaskListRules>) => selectTasks(mixed, { ...rules, ...options }, clock).map(entry => entry.record.id);
  assert.deepEqual(select({}), ['Earlier', 'Fair', 'Visit', 'Ongoing', 'Later', 'Undated']);
  assert.deepEqual(select({ reversed: true }), ['Later', 'Ongoing', 'Visit', 'Fair', 'Earlier', 'Undated']);
  assert.deepEqual(select({ moduleIds: ['cs'] }), ['Earlier', 'Visit', 'Ongoing']);
  assert.deepEqual(select({ moduleIds: ['general'] }), ['Fair', 'Undated']);
  assert.deepEqual(select({ sort: 'name' }), ['Earlier', 'Fair', 'Later', 'Ongoing', 'Undated', 'Visit']);
});


test('task type filters combine as alternatives and intersect module and status filters', () => {
  const quiz = item('Quiz', null, 'cs', 'ongoing');
  quiz.record.category = 'quiz';
  const exam = item('Exam', null, 'ma');
  exam.record.category = 'exam';
  const mixed = { ...data, tasks: [...data.tasks, quiz, exam], events: [event('Visit', '2026-12-13', 'cs')] };
  const select = (options: Partial<TaskListRules>) => selectTasks(mixed, { ...rules, sort: 'name', ...options }, clock).map(entry => entry.record.id);
  assert.deepEqual(select({ categoryIds: ['quiz', 'exam'] }), ['Exam', 'Quiz']);
  assert.deepEqual(select({ categoryIds: ['assignment', 'quiz'], moduleIds: ['cs'] }), ['Earlier', 'Ongoing', 'Quiz']);
  assert.deepEqual(select({ categoryIds: ['quiz'], tab: 'ongoing' }), ['Quiz']);
  assert.deepEqual(select({ categoryIds: ['quiz'], tab: 'pending' }), []);
  assert.deepEqual(select({ categoryIds: ['quiz'], moduleIds: ['general'] }), []);
  assert.deepEqual(select({ categoryIds: [] }), ['Earlier', 'Exam', 'Later', 'Ongoing', 'Quiz', 'Undated', 'Visit']);
});


test('Event can be filtered alone or alongside task types, combined with module and status choices', () => {
  const mixed = { ...data, events: [event('Visit', '2026-12-13', 'cs'), event('Fair', '2026-12-13')] };
  const select = (options: Partial<TaskListRules>) => selectTasks(mixed, { ...rules, sort: 'name', ...options }, clock).map(entry => entry.record.id);
  assert.deepEqual(select({ categoryIds: ['event'] }), ['Fair', 'Visit']);
  assert.deepEqual(select({ categoryIds: ['event', 'assignment'], moduleIds: ['cs'] }), ['Earlier', 'Ongoing', 'Visit']);
  assert.deepEqual(select({ categoryIds: ['event'], moduleIds: ['general'] }), ['Fair']);
  assert.deepEqual(select({ categoryIds: ['event'], tab: 'pending' }), ['Fair', 'Visit']);
  assert.deepEqual(select({ categoryIds: ['event'], tab: 'done' }), []);
});

test('the unfinished count is every task that isn’t done and every event that hasn’t ended', () => {
  const event = (id: string, day: string) => ({ createdAt: 1, record: { schemaVersion: 1 as const, appDataId: 'data', id, title: id, moduleId: null,
    when: createEventWhen({ startDate: day, endDate: day, startTime: null, endTime: null }, 'UTC') } });
  assert.equal(unfinishedCount(data, clock), 3);
  assert.equal(unfinishedCount({ ...data, events: [event('past', '2026-11-30'), event('now', '2026-12-01'), event('next', '2026-12-02')] }, clock), 5);
});
