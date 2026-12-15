import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createEventRepository } from '../../src/shared/features/events/data-access/eventRepository';
import { createEventWhen, type NewEvent } from '../../src/shared/features/events/domain/event';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createRecordDocument, mergeRecordDocuments, loadRecordDocument, prepareRecordChange, projectRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { createTestDriver } from '../helpers/sqliteDriver';

const when = (startDate: string, endDate = startDate) => createEventWhen({ startDate, endDate, startTime: null, endTime: null }, 'Asia/Singapore');
const event = (id: string): NewEvent => ({ id, title: `Title ${id}`, moduleId: null, when: when('2026-06-12') });

async function setup(name: string) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const options = { openDatabase: async () => db };
  return { events: createEventRepository(name, options), tasks: createTaskRepository(name, options) };
}

test('events are saved, listed, changed, deleted and restored apart from tasks', async () => {
  const { events, tasks } = await setup('events');
  await events.save(event('a'));
  await events.save(event('b'));
  assert.deepEqual((await events.list()).events.map(item => item.record), [
    { schemaVersion: 1, appDataId: (await events.load('a'))!.record.appDataId, ...event('a') },
    { schemaVersion: 1, appDataId: (await events.load('a'))!.record.appDataId, ...event('b') }]);
  assert.deepEqual((await tasks.list()).tasks, []);
  const changed = await events.change((await events.load('a'))!, { kind: 'patch', fields: { when: when('2026-06-13', '2026-06-15') } }, 'move');
  assert.deepEqual(changed.when, when('2026-06-13', '2026-06-15'));
  await events.change((await events.load('a'))!, { kind: 'delete' }, 'delete');
  assert.deepEqual((await events.list()).events.map(item => item.record.id), ['b']);
  assert.equal(await events.count(), 1);
  await events.restore('a');
  assert.equal(await events.count(), 2);
  assert.equal(await tasks.count(), 0);
});

test('retrying an event save creates it once, and saves await confirmation in their own repository', async () => {
  const { events, tasks } = await setup('event-saves');
  await events.save(event('a'));
  await events.save(event('a'));
  await tasks.save({ id: 't', title: 'Task', moduleId: null, category: 'admin', status: 'pending', deadline: null });
  assert.equal(await events.count(), 1);
  assert.deepEqual((await events.unconfirmedSaves()).map(save => save.requestId), ['create:a']);
  assert.deepEqual((await tasks.unconfirmedSaves()).map(save => save.requestId), ['create:t']);
  await events.confirmSave('create:a');
  assert.deepEqual(await events.unconfirmedSaves(), []);
  assert.equal((await tasks.unconfirmedSaves()).length, 1);
});

test('an event cannot be given a status, a deadline or no dates', async () => {
  const { events } = await setup('event-rules');
  await events.save(event('a'));
  const saved = (await events.load('a'))!;
  for (const fields of [{ status: 'done' }, { deadline: null }, { when: null }]) {
    await assert.rejects(events.change(saved, { kind: 'patch', fields }, JSON.stringify(fields)));
  }
});

test('two devices changing an event’s dates offline keep one complete range', () => {
  const root = saveRecordDocument('event', createRecordDocument('event', { schemaVersion: 1, appDataId: 'data', ...event('a') }));
  const timed = createEventWhen({ startDate: '2026-07-01', endDate: '2026-07-02', startTime: '09:00', endTime: '17:00' }, 'Asia/Singapore');
  const ranges = [when('2026-06-20', '2026-06-25'), timed];
  const [left, right] = ranges.map(range => prepareRecordChange('event', root, { kind: 'patch', fields: { when: range } }));
  const merged = [mergeRecordDocuments('event', left, right), mergeRecordDocuments('event', right, left)]
    .map(doc => projectRecordDocument('event', loadRecordDocument('event', saveRecordDocument('event', doc))));
  assert.deepEqual(merged[0].record.when, merged[1].record.when);
  assert.ok(ranges.some(range => isDeepStrictEqual(range, merged[0].record.when)));
  assert.equal(merged[0].conflicts.when?.length, 2);
});
