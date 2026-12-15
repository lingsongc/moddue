import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EditableTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import { conflictVersions } from '../../src/shared/features/entries/conflicts';
import { createEventWhen, type EventRecord } from '../../src/shared/features/events/domain/event';
import { createDeadline, type TaskRecord } from '../../src/shared/features/tasks/domain/task';

const context = { modules: [{ schemaVersion: 1 as const, appDataId: 'data', id: 'cs', handbookId: 'hb', code: 'CS2040S', name: null, colour: 'sky' }],
  now: new Date('2026-12-01T00:00:00Z'), timeZone: 'Asia/Singapore', moduleTerm: 'Module' };
const task: TaskRecord = { schemaVersion: 1, appDataId: 'data', id: 'a', title: 'Phone', moduleId: 'cs', category: 'quiz', status: 'done', deadline: null };
type Version = NonNullable<EditableTask['versions']>[number];
const version = (fields: Record<string, unknown>, isThisDevice = false): Version => ({ fields, changedAt: 1_797_000_000, isThisDevice });
const columns = (versions: Version[], record = task) => conflictVersions({ kind: 'task', item: { record, versions, createdAt: 1, deleted: false,
  context: new Uint8Array(), conflicts: Object.fromEntries(Object.keys(versions[0].fields).map(field => [field, versions.map(({ fields }) => fields[field])])) } }, context);

test('each device has a column of its conflicting values in words, led by the shown one', () => {
  const result = columns([version({ status: 'pending', title: 'Laptop', description: 'Notes' }, true), version({ status: 'done', title: 'Phone', description: null })],
    { ...task, description: null });
  assert.deepEqual(result.map(({ name, isCurrent, values }) => [name, isCurrent, values.map(({ label, text }) => `${label}: ${text}`)]), [
    ['Another device', true, ['Title: Phone', 'Status: Done', 'Description: No description']],
    ['This device', false, ['Title: Laptop', 'Status: Pending', 'Description: Notes']],
  ]);
});

test('shown values from different devices can be kept as they are', () => {
  const result = columns([version({ title: 'Phone', status: 'pending' }), version({ title: 'Laptop', status: 'done' })]);
  assert.deepEqual(result.map(({ name, isCurrent, fields }) => [name, isCurrent, fields]), [
    ['Mixed', true, { title: 'Phone', status: 'done' }],
    ['Another device', false, { title: 'Phone', status: 'pending' }],
    ['Another device', false, { title: 'Laptop', status: 'done' }],
  ]);
});

test('a version in a module that is no longer available is shown but cannot be chosen', () => {
  const result = columns([version({ moduleId: 'cs' }), version({ moduleId: 'gone' }), version({ moduleId: null })]);
  assert.deepEqual(result.map(({ values, isDisabled }) => [values[0].text, isDisabled]), [['CS2040S', false], ['Unavailable module', true], ['General', false]]);
});

test('the same deadline entered in two timezones can be told apart', () => {
  const singapore = createDeadline('2026-12-16', '23:59', 'Asia/Singapore'), perth = createDeadline('2026-12-16', '23:59', 'Australia/Perth');
  // The stored value and the conflicting one can hold their parts in a different order.
  const shown = Object.fromEntries(Object.entries(perth).reverse()) as typeof perth;
  const result = columns([version({ deadline: singapore }), version({ deadline: perth })], { ...task, deadline: shown });
  assert.deepEqual(result.map(({ values, isCurrent }) => [values[0].text, isCurrent]),
    [['Wed, 16 Dec 2026, 23:59 (Australia/Perth)', true], ['Wed, 16 Dec 2026, 23:59 (Asia/Singapore)', false]]);
});

test('conflicting event dates are offered as whole ranges', () => {
  const dates = (startTime: string | null, endTime: string | null) => createEventWhen({ startDate: '2026-12-22', endDate: '2026-12-22', startTime, endTime }, 'Asia/Singapore');
  const record: EventRecord = { schemaVersion: 1, appDataId: 'data', id: 'e', title: 'Camp', moduleId: null, when: dates(null, null) };
  const result = conflictVersions({ kind: 'event', item: { record, conflicts: { when: [dates(null, null), dates('09:00', '10:00')] },
    versions: [version({ when: dates(null, null) }), version({ when: dates('09:00', '10:00') })], createdAt: 1, deleted: false, context: new Uint8Array() } }, context);
  assert.deepEqual(result.map(({ values }) => values[0].text), ['22 Dec', '22 Dec, 09:00 - 10:00']);
});
