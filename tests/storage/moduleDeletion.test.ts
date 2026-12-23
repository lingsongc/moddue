import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createEventRepository } from '../../src/shared/features/events/data-access/eventRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { ModuleDeletedError } from '../../src/shared/sync/liveRecords';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { createRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { createTestDriver } from '../helpers/sqliteDriver';

const task = (id: string, moduleId: string | null = 'm') =>
  ({ id, title: `Title ${id}`, moduleId, category: 'assignment', status: 'pending' as const, deadline: null });

// An open Handbook with module m, its classes s1 and s2, its task kept, and its task removed, which is already deleted.
async function moduleWithContents() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const academic = createAcademicRepository('module-deletion', { openDatabase: async () => db });
  const tasks = createTaskRepository('module-deletion', { openDatabase: async () => db });
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  const slot = (id: string, startTime: string, endTime: string) => ({ schemaVersion: 1 as const, id, appDataId: handbook.appDataId,
    timetableId: 'timetable', moduleId: 'm', weekday: 'MON' as const, startTime, endTime, timezone: 'Asia/Singapore', location: null,
    sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' as const } });
  const { module } = await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [slot('s1', '08:00', '10:00'), slot('s2', '12:00', '14:00')], removedSlots: [] });
  await tasks.save(task('kept'));
  await tasks.save(task('removed'));
  await tasks.change((await tasks.load('removed'))!, { kind: 'delete' }, 'delete:removed');
  const listed = async () => (await tasks.list()).tasks.map(item => [item.record.id, item.record.moduleId]);
  const timetable = async () => {
    const saved = (await academic.loadTimetable())!;
    return [saved.modules.map(item => item.record.id), saved.slots.map(item => item.record.id)];
  };
  const store = async () => createRecordDocumentStore(db, await readLocalScope(db));
  const events = createEventRepository('module-deletion', { openDatabase: async () => db });
  return { db, academic, tasks, events, module, listed, timetable, store, appDataId: handbook.appDataId };
}

test('deleting a module hides its classes and tasks and restoring it brings them back', async () => {
  const { academic, tasks, module, listed, timetable } = await moduleWithContents();
  await academic.deleteModule(module);
  assert.deepEqual(await timetable(), [[], []]);
  assert.deepEqual(await listed(), []);
  assert.equal(await tasks.count(), 0);
  assert.equal((await tasks.load('kept'))!.deleted, true);
  await academic.restoreModule('m');
  await academic.restoreModule('m');
  assert.deepEqual(await timetable(), [['m'], ['s1', 's2']]);
  assert.deepEqual(await listed(), [['kept', 'm']]);
  assert.equal((await tasks.load('removed'))!.deleted, true);
  await assert.rejects(academic.restoreModule('missing'));
});

test('deleting a module writes nothing to its classes or tasks', async () => {
  const { academic, module, store } = await moduleWithContents();
  const heads = async () => [(await (await store()).read('slot', 's1'))!.view.heads, (await (await store()).read('task', 'kept'))!.view.heads];
  const before = await heads();
  await academic.deleteModule(module);
  assert.deepEqual(await heads(), before);
});

test('a task that arrives for a deleted module stays hidden until the module is restored', async () => {
  const { db, academic, module, listed, store, appDataId } = await moduleWithContents();
  await academic.deleteModule(module);
  const bytes = saveRecordDocument('task', createRecordDocument('task', { schemaVersion: 1, appDataId, ...task('late') }));
  const records = await store();
  const scope = await readLocalScope(db);
  await db.transaction(tx => records.receive(tx, 'task', 'late', bytes, scope));
  assert.deepEqual(await listed(), []);
  await academic.restoreModule('m');
  assert.deepEqual(await listed(), [['kept', 'm'], ['late', 'm']]);
});

test('a task restored on its own from a deleted module becomes General and stays there', async () => {
  const { academic, tasks, module, listed } = await moduleWithContents();
  await academic.deleteModule(module);
  assert.equal((await tasks.restore('kept')).moduleId, null);
  assert.deepEqual(await listed(), [['kept', null]]);
  await academic.restoreModule('m');
  assert.deepEqual(await listed(), [['kept', null]]);
});

test('a separately deleted task in a deleted module can be restored on its own', async () => {
  const { academic, tasks, module, listed } = await moduleWithContents();
  await academic.deleteModule(module);
  await tasks.restore('removed');
  assert.equal((await tasks.load('removed'))!.deleted, false);
  assert.deepEqual(await listed(), [['removed', null]]);
});

test('a task cannot be saved into a deleted module', async () => {
  const { academic, tasks, module, listed } = await moduleWithContents();
  await tasks.save(task('general', null));
  const general = (await tasks.load('general'))!;
  const kept = (await tasks.load('kept'))!;
  await academic.deleteModule(module);
  await assert.rejects(tasks.save(task('new')), ModuleDeletedError);
  await assert.rejects(tasks.change(general, { kind: 'patch', fields: { moduleId: 'm' } }, 'move'), ModuleDeletedError);
  await assert.rejects(tasks.change(kept, { kind: 'patch', fields: { title: 'Changed' } }, 'rename'), ModuleDeletedError);
  assert.equal(await tasks.load('new'), null);
  assert.equal((await tasks.load('kept'))!.record.title, 'Title kept');
  await tasks.change(kept, { kind: 'patch', fields: { title: 'Changed', moduleId: null } }, 'move to general');
  assert.deepEqual(await listed(), [['general', null], ['kept', null]]);
});

test('a class cannot be saved into a deleted module', async () => {
  const { academic, module, timetable } = await moduleWithContents();
  const { slots: [first] } = (await academic.loadTimetable())!;
  await academic.deleteModule(module);
  await assert.rejects(academic.saveModule({ module, slots: [{ ...first.record, id: 's3', startTime: '15:00', endTime: '16:00' }], removedSlots: [] }), ModuleDeletedError);
  await academic.restoreModule('m');
  assert.deepEqual(await timetable(), [['m'], ['s1', 's2']]);
});

test('edits made before a module was deleted elsewhere can be saved once it is restored', async () => {
  const { academic, module } = await moduleWithContents();
  const [first] = (await academic.loadTimetable())!.slots;
  const edit = { module: { ...module, record: { ...module.record, name: 'Algorithms' } },
    slots: [first, { ...first.record, id: 's3', startTime: '15:00', endTime: '16:00' }], removedSlots: [] };
  await academic.deleteModule(module);
  await assert.rejects(academic.saveModule(edit), ModuleDeletedError);
  await academic.restoreModule('m');
  await academic.saveModule(edit);
  const saved = (await academic.loadTimetable())!;
  assert.equal(saved.modules[0].record.name, 'Algorithms');
  assert.deepEqual(saved.slots.map(item => item.record.id), ['s1', 's2', 's3']);
});

test('module contents count live classes and tasks', async () => {
  const { academic } = await moduleWithContents();
  assert.deepEqual(await academic.moduleContents('m'), { classes: 2, tasks: 1, events: 0, notes: 0, files: 0 });
});

test('an event goes to the bin with its module, and can be restored with it or on its own', async () => {
  const { academic, events, module } = await moduleWithContents();
  const save = (id: string) => events.save({ id, title: id, moduleId: 'm', when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' } });
  await save('visit');
  await save('talk');
  assert.equal((await academic.moduleContents('m')).events, 2);
  await academic.deleteModule(module);
  assert.equal(await events.count(), 0);
  await assert.rejects(save('late'), ModuleDeletedError);
  assert.equal((await events.restore('talk')).moduleId, null);
  await academic.restoreModule('m');
  assert.deepEqual((await events.list()).events.map(item => [item.record.id, item.record.moduleId]).sort(), [['talk', null], ['visit', 'm']]);
});
