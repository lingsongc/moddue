import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/sqlWrapper';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository, type HandbookDraft } from '../../src/shared/features/academic/data-access/academicRepository';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { countPendingUploads, readLocalScope } from '../../src/shared/sync/localRecords';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createTestDriver } from '../helpers/sqliteDriver';

async function setup() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  return { db, repo: createAcademicRepository('academic-test', { openDatabase: async () => db }) };
}

const draft = (id: string, name = 'AY2026/27 · Semester 1'): HandbookDraft => ({
  id, name, educationLevel: 'university', studyYear: 2, academicPeriod: 'semester-1', academicYear: '2026/27',
  institution: null, programmeOrLevel: null, startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
});

test('every saved Handbook is listed, not only the open one', async () => {
  const { repo } = await setup();
  assert.deepEqual(await repo.listHandbooks(), []);
  await repo.saveHandbook(draft('first'), 'first-timetable');
  await repo.saveHandbook(draft('second', 'AY2026/27 · Semester 2'), 'second-timetable');
  assert.deepEqual((await repo.listHandbooks()).map(handbook => handbook.id).sort(), ['first', 'second']);
});

test('an unfinished setup draft is kept on the device until it is cleared', async () => {
  const { repo } = await setup();
  assert.equal(await repo.loadSetupDraft(), null);
  await repo.saveSetupDraft({ version: 1, step: 2 });
  await repo.saveSetupDraft({ version: 1, step: 3 });
  assert.deepEqual(await repo.loadSetupDraft(), { version: 1, step: 3 });
  await repo.clearSetupDraft();
  assert.equal(await repo.loadSetupDraft(), null);
});

test('saving the Handbook removes the setup draft', async () => {
  const { repo } = await setup();
  await repo.saveSetupDraft({ version: 1, step: 3 });
  await repo.saveHandbook(draft('handbook'), 'timetable');
  assert.equal(await repo.loadSetupDraft(), null);
});

test('no Handbook is open on a new device', async () => {
  const { repo } = await setup();
  assert.equal(await repo.currentHandbook(), null);
});

test('confirming a Handbook saves it with its timetable and opens it', async () => {
  const { db, repo } = await setup();
  const saved = await repo.saveHandbook(draft('handbook'), 'timetable');
  assert.equal(saved.handbook.name, 'AY2026/27 · Semester 1');
  assert.equal(saved.timetable.id, 'timetable');
  assert.equal(saved.timetable.handbookId, 'handbook');
  assert.deepEqual(await repo.currentHandbook(), saved);
  const store = await createRecordDocumentStore(db, await readLocalScope(db));
  assert.equal((await store.pending()).length, 2);
});

test('saving the same Handbook again updates its details without a second Handbook or timetable', async () => {
  const { db, repo } = await setup();
  await repo.saveHandbook(draft('handbook'), 'timetable');
  const updated = await repo.saveHandbook(draft('handbook', 'Renamed'), 'unused');
  assert.equal(updated.handbook.name, 'Renamed');
  assert.equal(updated.timetable.id, 'timetable');
  const store = await createRecordDocumentStore(db, await readLocalScope(db));
  assert.equal((await store.list('handbook')).length, 1);
  assert.equal((await store.list('timetable')).length, 1);
});

test('a Handbook keeps its teaching period and special weeks when saved and updated', async () => {
  const { repo } = await setup();
  const teachingPeriod = { start: '2026-08-10', end: '2026-12-05' };
  const recess = { kind: 'recess' as const, start: '2026-09-19', end: '2026-09-27' };
  await repo.saveHandbook({ ...draft('handbook'), teachingPeriod, specialWeeks: [recess] }, 'timetable');
  const finals = { kind: 'finals' as const, start: '2026-11-21', end: '2026-12-05' };
  await repo.saveHandbook({ ...draft('handbook'), teachingPeriod, specialWeeks: [recess, finals] }, 'timetable');
  const open = await repo.currentHandbook();
  assert.deepEqual(open?.handbook.teachingPeriod, teachingPeriod);
  assert.deepEqual(open?.handbook.specialWeeks, [recess, finals]);
});

test('a newer Handbook becomes the open one and the earlier one is kept', async () => {
  const { db, repo } = await setup();
  await repo.saveHandbook(draft('first'), 'first-timetable');
  await repo.saveHandbook(draft('second', 'AY2026/27 · Semester 2'), 'second-timetable');
  assert.equal((await repo.currentHandbook())?.handbook.id, 'second');
  const store = await createRecordDocumentStore(db, await readLocalScope(db));
  assert.deepEqual((await store.list('handbook')).map(view => view.record.id), ['first', 'second']);
});

test('an invalid Handbook is not saved and does not change the open Handbook', async () => {
  const { repo } = await setup();
  await repo.saveHandbook(draft('first'), 'first-timetable');
  await assert.rejects(repo.saveHandbook({ ...draft('broken'), endDate: '2026-01-01', teachingPeriod: null, specialWeeks: [] }, 'broken-timetable'));
  assert.equal((await repo.currentHandbook())?.handbook.id, 'first');
});

const module = (appDataId: string, code = 'CS2040S') =>
  ({ schemaVersion: 1 as const, id: 'module', appDataId, handbookId: 'handbook', code, name: null, colour: 'sky' });
const slot = (appDataId: string, id: string, startTime = '10:00') => ({
  schemaVersion: 1 as const, id, appDataId, timetableId: 'timetable', moduleId: 'module', weekday: 'MON' as const, startTime, endTime: '12:00',
  timezone: 'Asia/Singapore', location: null, sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' as const },
});

async function withHandbook() {
  const env = await setup();
  const current = await env.repo.saveHandbook(draft('handbook'), 'timetable');
  return { ...env, appDataId: current.handbook.appDataId };
}

test('without an open Handbook there is no timetable to load', async () => {
  const { repo } = await setup();
  assert.equal(await repo.loadTimetable(), null);
});

test('Handbook overviews list every Handbook latest first, with its modules and which one is open', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveHandbook({ ...draft('later', 'AY2026/27 · Semester 2'), startDate: '2027-01-11', endDate: '2027-08-01' }, 'later-timetable');
  await repo.switchHandbook('handbook');
  await repo.saveModule({ module: module(appDataId), slots: [], removedSlots: [] });
  const overviews = await repo.handbookOverviews();
  assert.equal(overviews.currentId, 'handbook');
  assert.deepEqual(overviews.handbooks.map(item => [item.handbook.id, item.modules.map(module => module.code)]),
    [['later', []], ['handbook', ['CS2040S']]]);
});

test('editing a Handbook saves only its changed fields and keeps edits made meanwhile', async () => {
  const { repo } = await withHandbook();
  const first = await repo.loadHandbook('handbook');
  const second = await repo.loadHandbook('handbook');
  assert.ok(first && second);
  await repo.updateHandbook({ ...first, record: { ...first.record, name: 'Renamed' } });
  await repo.updateHandbook({ ...second, record: { ...second.record, endDate: '2027-01-17' } });
  const saved = await repo.loadHandbook('handbook');
  assert.equal(saved?.record.name, 'Renamed');
  assert.equal(saved?.record.endDate, '2027-01-17');
  assert.equal(await repo.loadHandbook('missing'), null);
});

test('switching opens another saved Handbook, and an unknown one is refused', async () => {
  const { repo } = await withHandbook();
  await repo.saveHandbook(draft('second'), 'second-timetable');
  await repo.switchHandbook('handbook');
  assert.equal((await repo.currentHandbook())?.handbook.id, 'handbook');
  await assert.rejects(repo.switchHandbook('missing'));
  assert.equal((await repo.currentHandbook())?.handbook.id, 'handbook');
});

test('a device with Handbooks but none open opens the one with the latest start date', async () => {
  const { db, repo } = await setup();
  assert.equal(await repo.openLatestHandbook(), false);
  await repo.saveHandbook(draft('earlier'), 'earlier-timetable');
  await repo.saveHandbook({ ...draft('later'), startDate: '2027-01-11', endDate: '2027-08-01' }, 'later-timetable');
  await db.execute('DELETE FROM current_handbook');
  assert.equal(await repo.openLatestHandbook(), true);
  assert.equal((await repo.currentHandbook())?.handbook.id, 'later');
  await repo.switchHandbook('earlier');
  assert.equal(await repo.openLatestHandbook(), true);
  assert.equal((await repo.currentHandbook())?.handbook.id, 'earlier');
});

test('timetable setup is complete while the open Handbook has a saved module', async () => {
  const { repo: empty } = await setup();
  assert.equal(await empty.timetableSetup(), 'no-handbook');
  const { repo, appDataId } = await withHandbook();
  assert.equal(await repo.timetableSetup(), 'incomplete');
  const saved = await repo.saveModule({ module: module(appDataId), slots: [], removedSlots: [] });
  assert.equal(await repo.timetableSetup(), 'complete');
  await repo.deleteModule(saved.module, []);
  assert.equal(await repo.timetableSetup(), 'incomplete');
});

test('a saved module and its classes load back for the open Handbook', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a'), slot(appDataId, 'b', '08:00')], removedSlots: [] });
  const loaded = await repo.loadTimetable();
  assert.deepEqual(loaded?.modules.map(item => item.record.code), ['CS2040S']);
  assert.deepEqual(loaded?.slots.map(item => item.record.startTime), ['10:00', '08:00']);
});

test('saving a loaded module changes its fields, updates kept classes and deletes removed ones', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a'), slot(appDataId, 'b')], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  const [a, b] = loaded.slots;
  await repo.saveModule({
    module: { ...loaded.modules[0], record: { ...loaded.modules[0].record, colour: 'rose' } },
    slots: [{ ...a, record: { ...a.record, startTime: '09:00' } }], removedSlots: [b],
  });
  const after = (await repo.loadTimetable())!;
  assert.equal(after.modules[0].record.colour, 'rose');
  assert.deepEqual(after.slots.map(item => [item.record.id, item.record.startTime]), [['a', '09:00']]);
});

test('saving only a module’s details keeps its classes', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a'), slot(appDataId, 'b')], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  await repo.saveModule({ module: { ...loaded.modules[0], record: { ...loaded.modules[0].record, code: 'CS2040C', colour: 'rose' } }, slots: [], removedSlots: [] });
  const after = (await repo.loadTimetable())!;
  assert.deepEqual([after.modules[0].record.code, after.modules[0].record.colour], ['CS2040C', 'rose']);
  assert.deepEqual(after.slots.map(item => item.record.id).sort(), ['a', 'b']);
});

test('saving a module with no changes notifies no one', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a')], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  let saves = 0;
  const unsubscribe = repo.subscribeSaves(() => { saves++; });
  await repo.saveModule({ module: loaded.modules[0], slots: loaded.slots, removedSlots: [] });
  unsubscribe();
  assert.equal(saves, 0);
});

test('a module whose first save already landed is updated, not created twice', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [], removedSlots: [] });
  await repo.saveModule({ module: module(appDataId, 'CS2040'), slots: [], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  assert.deepEqual(loaded.modules.map(item => item.record.code), ['CS2040']);
});

test('an invalid class saves nothing for its module', async () => {
  const { repo, appDataId } = await withHandbook();
  await assert.rejects(repo.saveModule({ module: module(appDataId), slots: [{ ...slot(appDataId, 'a'), endTime: '09:00' }], removedSlots: [] }));
  assert.deepEqual((await repo.loadTimetable())!.modules, []);
});

test('deleting a module removes it and its classes from the timetable', async () => {
  const { repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a')], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  await repo.deleteModule(loaded.modules[0], loaded.slots);
  const after = (await repo.loadTimetable())!;
  assert.deepEqual([after.modules.length, after.slots.length], [0, 0]);
});

test('deleting a class removes only that class and keeps it as a deleted record', async () => {
  const { db, repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [slot(appDataId, 'a'), slot(appDataId, 'b', '08:00')], removedSlots: [] });
  const loaded = (await repo.loadTimetable())!;
  await repo.deleteClass(loaded.slots.find(item => item.record.id === 'a')!);
  const after = (await repo.loadTimetable())!;
  assert.deepEqual([after.modules.length, after.slots.map(item => item.record.id)], [1, ['b']]);
  const store = await createRecordDocumentStore(db, await readLocalScope(db));
  assert.equal((await store.read('slot', 'a'))!.view.deleted, true);
});

test('an edit made from an older loaded version keeps a change made meanwhile as a conflict', async () => {
  const { db, repo, appDataId } = await withHandbook();
  await repo.saveModule({ module: module(appDataId), slots: [], removedSlots: [] });
  const shown = (await repo.loadTimetable())!.modules[0];
  await repo.saveModule({ module: { ...shown, record: { ...shown.record, colour: 'teal' } }, slots: [], removedSlots: [] });
  await repo.saveModule({ module: { ...shown, record: { ...shown.record, colour: 'rose' } }, slots: [], removedSlots: [] });
  const store = await createRecordDocumentStore(db, await readLocalScope(db));
  assert.deepEqual((await store.read('module', 'module'))!.view.conflicts.colour, ['rose', 'teal']);
});

test('Handbook and timetable saves are counted, announced to save listeners and wait to upload alongside tasks', async () => {
  const { db, repo } = await setup();
  let saves = 0;
  repo.subscribeSaves(() => { saves += 1; });
  assert.equal(await repo.countHandbooks(), 0);
  const { handbook } = await repo.saveHandbook(draft('handbook'), 'timetable');
  await repo.saveModule({ module: module(handbook.appDataId), slots: [slot(handbook.appDataId, 'a')], removedSlots: [] });
  const tasks = createTaskRepository('academic-test', { openDatabase: async () => db });
  await tasks.save({ id: 'task', title: 'Essay', moduleId: null, category: 'assignment', status: 'pending', deadline: null });
  assert.equal(saves, 2);
  assert.equal(await repo.countHandbooks(), 1);
  assert.equal(await countPendingUploads(db), 5);
});
