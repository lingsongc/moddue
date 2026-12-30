import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createEventRepository } from '../../src/shared/features/events/data-access/eventRepository';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createLinkRepository } from '../../src/shared/features/files/data-access/linkRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { readLiveRecords } from '../../src/shared/sync/liveRecords';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { createTestDriver } from '../helpers/sqliteDriver';

const pdf = () => new Blob(['pdf bytes'], { type: 'application/pdf' });
const task = { type: 'task', id: 't' } as const;
const event = { type: 'event', id: 'e' } as const;

async function setup() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const options = { openDatabase: async () => db };
  const academic = createAcademicRepository('links', options);
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  const { module } = await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [], removedSlots: [] });
  const tasks = createTaskRepository('links', options);
  const events = createEventRepository('links', options);
  await tasks.save({ id: 't', title: 'Assignment 2', moduleId: 'm', category: 'assignment', status: 'pending', deadline: null });
  await events.save({ id: 'e', title: 'Talk', moduleId: 'm', when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' } });
  const files = createAttachmentRepository(createMemoryContentStore(), 'links', options);
  await files.add({ id: 'a', moduleId: 'm', filename: 'Brief.pdf', contents: pdf() });
  const links = createLinkRepository('links', options);
  const store = async () => createRecordDocumentStore(db, await readLocalScope(db));
  const records = async () => (await (await store()).list('contentLink')).map(view => ({ id: view.record.id, deleted: view.deleted }));
  const count = async (id = 'a') => (await files.list()).files.find(file => file.attachment.id === id)?.links;
  return { db, academic, module, tasks, events, files, links, store, records, count, appDataId: handbook.appDataId };
}

test('linking a file to a task shows it from both sides', async () => {
  const { links, count } = await setup();
  await links.link(task, 'a');
  assert.deepEqual(await links.filesOf(task), ['a']);
  assert.deepEqual(await links.sourcesOf('a'), [task]);
  assert.equal(await count(), 1);
});

test('linking a file to an event shows it from both sides', async () => {
  const { links, count } = await setup();
  await links.link(event, 'a');
  assert.deepEqual(await links.filesOf(event), ['a']);
  assert.deepEqual(await links.sourcesOf('a'), [event]);
  await links.link(task, 'a');
  assert.equal(await count(), 2);
});

test('linking twice keeps one link', async () => {
  const { links, records } = await setup();
  await links.link(task, 'a');
  await links.link(task, 'a');
  assert.equal((await records()).length, 1);
});

test('unlinking removes the link, and linking again makes a new one so a removal elsewhere can’t undo it', async () => {
  const { links, records, count } = await setup();
  await links.link(task, 'a');
  const [first] = await records();
  await links.unlink(task, 'a');
  assert.deepEqual(await links.filesOf(task), []);
  assert.equal(await count(), 0);
  await links.link(task, 'a');
  const after = await records();
  assert.equal(after.length, 2);
  assert.deepEqual(after.find(record => record.id === first.id), { id: first.id, deleted: true });
  assert.equal(await count(), 1);
});

test('links made on two devices show once and one unlink clears them', async () => {
  const { links, store, records, count, appDataId } = await setup();
  await links.link(task, 'a');
  await (await store()).save({ requestId: 'other-device', type: 'contentLink', id: 'other', command: { kind: 'create',
    record: { schemaVersion: 1, id: 'other', appDataId, source: task, target: { type: 'attachment', id: 'a' } } } });
  assert.deepEqual(await links.filesOf(task), ['a']);
  assert.deepEqual(await links.sourcesOf('a'), [task]);
  assert.equal(await count(), 1);
  await links.unlink(task, 'a');
  assert.ok((await records()).every(record => record.deleted));
  assert.equal((await records()).length, 2);
});

test('a deleted task keeps its links for Restore, and a deleted module hides them', async () => {
  const { links, tasks, academic, module, count } = await setup();
  await links.link(task, 'a');
  await tasks.change((await tasks.load('t'))!, { kind: 'delete' }, 'delete:t');
  assert.equal(await count(), 0);
  assert.deepEqual(await links.sourcesOf('a'), []);
  assert.deepEqual(await links.filesOf(task), ['a']);
  await tasks.restore('t');
  assert.equal(await count(), 1);
  await academic.deleteModule(module);
  await academic.restoreModule('m');
  assert.equal(await count(), 1);
  await academic.deleteModule((await academic.loadTimetable())!.modules[0]);
  assert.deepEqual(await links.sourcesOf('a'), []);
});

test('a deleted file drops out of every task until restored', async () => {
  const { links, files, records, count } = await setup();
  await links.link(task, 'a');
  await files.remove('a');
  assert.equal((await files.list()).files.some(file => file.attachment.id === 'a'), false);
  assert.deepEqual(await records().then(list => list.map(record => record.deleted)), [false]);
  await files.restore('a');
  assert.equal(await count(), 1);
});

test('linking a deleted file or task is refused and writes nothing', async () => {
  const { links, files, tasks, records } = await setup();
  await files.add({ id: 'gone', moduleId: 'm', filename: 'Gone.pdf', contents: pdf() });
  await files.remove('gone');
  await assert.rejects(links.link(task, 'gone'));
  await assert.rejects(links.link(task, 'missing'));
  await tasks.change((await tasks.load('t'))!, { kind: 'delete' }, 'delete:t');
  await assert.rejects(links.link(task, 'a'));
  assert.deepEqual(await records(), []);
});

test('a link is a save that sync hears', async () => {
  const { links } = await setup();
  let saves = 0;
  links.subscribeSaves(() => { saves++; });
  await links.link(task, 'a');
  await links.unlink(task, 'a');
  assert.equal(saves, 2);
});

test('a linked file stays available through a task outside its deleted module, but not once the file itself is deleted', async () => {
  const { links, files, academic, tasks } = await setup();
  await tasks.save({ id: 'g', title: 'Essay', moduleId: null, category: 'assignment', status: 'pending', deadline: null });
  await links.link({ type: 'task', id: 'g' }, 'a');
  await academic.deleteModule((await academic.loadTimetable())!.modules[0]);
  assert.deepEqual((await files.listByIds(['a'])).files.map(file => file.attachment.id), ['a']);
  await academic.restoreModule('m');
  await files.remove('a');
  assert.deepEqual((await files.listByIds(['a'])).files, []);
});

test('live records, which a merge copies, leave out links whose task or file isn’t live', async () => {
  const { db, links, tasks, files } = await setup();
  const liveLinks = async () => (await readLiveRecords(db, await readLocalScope(db))).filter(live => live.type === 'contentLink').length;
  await links.link(task, 'a');
  await links.link(event, 'a');
  assert.equal(await liveLinks(), 2);
  await tasks.change((await tasks.load('t'))!, { kind: 'delete' }, 'delete:t');
  assert.equal(await liveLinks(), 1);
  await files.remove('a');
  assert.equal(await liveLinks(), 0);
});
