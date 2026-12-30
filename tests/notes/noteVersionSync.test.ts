import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { runFinalSync } from '../../src/shared/features/account/finalSync';
import { copyItemsIn } from '../../src/shared/features/notes/copyItems';
import { createNoteRepository } from '../../src/shared/features/notes/data-access/noteRepository';
import { openNoteSession } from '../../src/shared/features/notes/editor/noteSession';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import type { DriveScope } from '../../src/shared/sync/drive/driveTransport';
import { createManualRecordSync } from '../../src/shared/sync/drive/manualRecordSync';
import { mergeIntoCloudDataset } from '../../src/shared/sync/drive/mergeDataset';
import { interimSnapshotLimits } from '../../src/shared/sync/drive/snapshotLimits';
import { createSyncNow } from '../../src/shared/sync/drive/syncNow';
import type { GoogleGrant } from '../../src/shared/sync/google/credentials';
import { countPendingUploads, readLocalScope } from '../../src/shared/sync/localRecords';
import { createPlacement } from '../../src/shared/sync/placement';
import { createNoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';
import type { NoteVersion } from '../../src/shared/sync/notes/noteVersionFile';
import { createNoteVersionStore } from '../../src/shared/sync/notes/noteVersionStore';
import { createNoteVersionSync } from '../../src/shared/sync/notes/noteVersionSync';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { FakeDrive } from '../helpers/fakeDrive';
import { docOf, element, paragraphUpdate, textOf } from '../helpers/noteDocs';
import { createTestDriver } from '../helpers/sqliteDriver';

const scope: DriveScope = { accountSub: 'account-a', appDataId: 'dataset-a', generation: 1 };
const minute = 60_000;
const start = Date.UTC(2026, 11, 23, 8);
let names = 0;

async function newDatabase() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  return db;
}

// One device on the shared dataset, whose clock the test moves.
async function device(cloud: FakeDrive, { limits = interimSnapshotLimits, workBudget }: { limits?: typeof interimSnapshotLimits; workBudget?: number } = {}) {
  const db = await newDatabase();
  await db.execute('UPDATE app_data SET id = ?, generation = 1', [scope.appDataId]);
  const clock = { now: start };
  const text = createNoteTextStore(db, { now: () => clock.now });
  const versions = createNoteVersionStore(db, undefined, () => clock.now);
  const announced: string[] = [];
  const name = `note-sync-${names++}`;
  const notes = createNoteRepository(name, { openDatabase: async () => db });
  const runner = async () => createManualRecordSync({ database: db, records: await createRecordDocumentStore(db, scope), transport: cloud, scope, limits, workBudget,
    notes: createNoteVersionSync({ store: versions, scope, limits, now: () => clock.now, onChange: id => announced.push(id) }) });
  const count = async (sql: string) => Number((await db.query(`SELECT COUNT(*) AS n FROM ${sql}`))[0].n);
  return { db, clock, text, versions, notes, announced, runner, count, name,
    sync: async () => (await runner()).sync(),
    /** Changes the saved text the way an editor does, adding only what changed. */
    async edit(change: (doc: Y.Doc) => void, noteId = 'n') {
      const doc = docOf((await text.load(noteId)).update);
      let update: Uint8Array | undefined;
      doc.once('updateV2', (added: Uint8Array) => { update = added; });
      doc.transact(() => change(doc));
      await text.append(noteId, update!, 1);
    },
    async release(noteId = 'n') { await text.release(noteId); },
    shown: async (noteId = 'n') => textOf((await text.load(noteId)).update),
    pending: () => countPendingUploads(db),
  };
}
const addLine = (line: string) => (doc: Y.Doc) => {
  const blocks = doc.getXmlFragment(noteFragment);
  blocks.insert(blocks.length, [element('paragraph', [line])]);
};
const deleteFrom = (index: number, length: number) => (doc: Y.Doc) => {
  ((doc.getXmlFragment(noteFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText).delete(index, length);
};
const noteVersions = (cloud: FakeDrive) => [...cloud.objects.values()].filter(object => object.noteId);

test('text typed on two offline devices ends up the same on both', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('from a'));
  await b.edit(addLine('from b'));
  for (const side of [a, b]) { await side.release(); await side.sync(); }
  a.announced.length = 0;
  await a.sync();
  assert.deepEqual((await a.shown()).split('\n').sort(), ['from a', 'from b']);
  assert.equal(await a.shown(), await b.shown());
  assert.deepEqual([await a.pending(), await b.pending()], [0, 0]);
  assert.deepEqual(a.announced, ['n']);
});

test('a deletion on its own reaches the other device, and is saved there', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('Hello'));
  await a.release(); await a.sync(); await b.sync();
  assert.equal(await b.shown(), 'Hello');
  await a.edit(deleteFrom(1, 4));
  await a.release(); await a.sync(); await b.sync();
  assert.equal(await b.shown(), 'H');
});

test('text that arrives before its note is shown once the note arrives', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('early'));
  await a.release(); await a.sync(); await b.sync();
  assert.deepEqual(await b.notes.list(), []);
  await a.notes.create({ id: 'n', title: 'Week 1', moduleId: null, folderId: null });
  await a.sync(); await b.sync();
  assert.equal((await b.notes.list())[0].note.title, 'Week 1');
  assert.equal(await b.shown(), 'early');
});

test('a lost upload reply leaves one version and the same text, and retrying adds no version', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('Hello'));
  await a.release();
  cloud.loseReply = true;
  await assert.rejects(a.sync());
  assert.equal(await a.pending(), 1);
  await assert.rejects(a.sync());
  cloud.offline = false;
  await a.sync(); await b.sync();
  assert.equal(noteVersions(cloud).length, 2);
  assert.equal(await a.count('note_versions'), 1);
  assert.equal(await b.count('note_versions'), 1);
  assert.equal(await b.shown(), 'Hello');
  assert.equal(await a.pending(), 0);
});

test('receiving twenty versions leaves one saved row of text and every version', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  for (let index = 0; index < 20; index++) {
    await a.edit(addLine(`line ${index}`));
    await a.release(); await a.sync();
  }
  await b.sync();
  assert.equal(await b.count('note_updates'), 1);
  assert.equal(await b.count('note_versions'), 20);
  assert.equal(await b.shown(), await a.shown());
});

test('versions received twice or out of order change nothing more', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  for (const line of ['one', 'two']) { await a.edit(addLine(line)); await a.release(); await a.sync(); }
  const versions: NoteVersion[] = [];
  for (const { id } of await a.db.query('SELECT id FROM note_versions ORDER BY rowid')) versions.push(await a.versions.read(a.db, String(id)));
  const receive = (version: NoteVersion) => b.db.transaction(tx => b.versions.receive(tx, version, start));
  assert.equal(await receive(versions[1]), true);
  const { seq } = await b.text.load('n');
  assert.equal(await receive(versions[0]), true);
  assert.equal(await receive(versions[1]), false);
  assert.equal(await b.shown(), 'one\ntwo');
  assert.equal((await b.text.load('n')).seq, seq);
  assert.equal(await b.pending(), 0);
});

test('typing during an upload keeps the new text waiting', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  await a.edit(addLine('before'));
  await a.release();
  cloud.afterCreate = async () => { cloud.afterCreate = undefined; await a.edit(addLine('during')); };
  const result = await a.sync();
  assert.equal(result.more, false);
  assert.equal(await a.pending(), 1);
  await a.release(); await a.sync();
  assert.equal(await a.pending(), 0);
  assert.equal(noteVersions(cloud).length, 2);
});

test('a note being typed in waits 60 seconds after the last edit, or 5 minutes at most, without asking for another run', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  await a.edit(addLine('first'));
  a.clock.now = start + minute - 1;
  const waiting = await a.sync();
  assert.deepEqual([waiting.published, waiting.more, await a.pending()], [0, false, 1]);
  a.clock.now = start + minute;
  assert.equal((await a.sync()).published, 1);

  // Text typed after an upload starts a wait of its own.
  const again = a.clock.now + 10 * minute;
  for (let time = again; time < again + 5 * minute; time += minute / 2) { a.clock.now = time; await a.edit(addLine('more')); }
  a.clock.now = again + 5 * minute - 1;
  assert.equal((await a.sync()).published, 0);
  a.clock.now = again + 5 * minute;
  assert.equal((await a.sync()).published, 1);
  await a.edit(addLine('later'));
  a.clock.now += minute - 1;
  assert.equal((await a.sync()).published, 0);
});

test('releasing uploads at once', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  await a.edit(addLine('one'), 'n');
  await a.edit(addLine('two'), 'other');
  await a.text.release('n');
  assert.equal((await a.sync()).published, 1);
  await a.versions.releaseAll();
  assert.equal((await a.sync()).published, 1);
  assert.equal(await a.pending(), 0);
});

test('a note too large to sync stays waiting, and others upload', async () => {
  const cloud = new FakeDrive(), a = await device(cloud, { limits: { ...interimSnapshotLimits, nativeBytes: 2000 } });
  await a.edit(addLine('x'.repeat(5000)), 'large');
  await a.edit(addLine('small'), 'small');
  await a.notes.create({ id: 'small', title: 'Small', moduleId: null, folderId: null });
  await a.versions.releaseAll();
  for (let run = 0; run < 3; run++) {
    const result = await a.sync();
    assert.deepEqual([result.tooLarge, result.more], [1, false]);
  }
  assert.deepEqual(noteVersions(cloud).map(object => object.noteId), ['small']);
  assert.equal(await a.pending(), 1);
  assert.equal(await a.count("note_versions WHERE note_id = 'large'"), 0);
});

test('a version of text too large for Drive stays on the device, and the note syncs once it is cut down', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  let long = '';
  for (let index = 0; long.length < 1.2 * interimSnapshotLimits.nativeBytes; index++) long += `${index} `;
  await a.edit(addLine(long));
  await a.versions.capture('n', 'before-markdown');
  await a.versions.capture('n', 'before-markdown');
  await a.release();
  assert.equal((await a.sync()).tooLarge, 1);
  assert.equal((await a.versions.history('n')).length, 1);
  await a.edit(deleteFrom(5, long.length - 5));
  await a.release();
  assert.equal((await a.sync()).tooLarge, 0);
  assert.equal(await a.pending(), 0);
});

test('notes and records share one budget, and what is left asks for another run', async () => {
  const cloud = new FakeDrive(), a = await device(cloud, { workBudget: 2 });
  await a.notes.create({ id: 'n', title: 'One', moduleId: null, folderId: null });
  for (const id of ['n', 'p', 'q']) await a.edit(addLine(id), id);
  await a.versions.releaseAll();
  const first = await a.sync();
  assert.deepEqual([first.published, first.more], [2, true]);
  let result = first;
  for (let run = 0; run < 10 && result.more; run++) result = await a.sync();
  assert.equal(result.more, false);
  assert.equal(await a.pending(), 0);
});

test('a run whose session ended writes nothing', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('Hello'));
  await a.release();
  const stale = await a.runner();
  cloud.afterCreate = async () => { cloud.afterCreate = undefined; await stale.disconnect(); };
  await assert.rejects(stale.sync());
  assert.equal(await a.pending(), 1);
  await a.sync();
  const receiving = await b.runner();
  cloud.beforeDownload = async () => { cloud.beforeDownload = undefined; await receiving.disconnect(); };
  await assert.rejects(receiving.sync());
  assert.equal(await b.shown(), '');
  assert.equal(await b.count('note_versions'), 0);
});

test('an unreadable note file is set aside and the rest still arrive', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('bad'), 'bad');
  await a.edit(addLine('good'), 'good');
  await a.versions.releaseAll(); await a.sync();
  const bad = noteVersions(cloud).find(object => object.noteId === 'bad')!;
  bad.body = bad.body.replace(/"stateLength":\d+/, '"stateLength":1');
  const result = await b.sync();
  assert.equal(result.attention, 1);
  assert.equal(await b.shown('good'), 'good');
  assert.equal(await b.shown('bad'), '');
});

test('text received while the note is open appears in it', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.edit(addLine('one'));
  await a.release(); await a.sync(); await b.sync();
  let changed = (_: string) => {};
  const open = await openNoteSession('n', { store: b.text, versions: b.versions, announce: () => {}, onTextChange: listener => { changed = listener; return () => {}; } });
  await a.edit(addLine('two'));
  await a.release(); await a.sync(); await b.sync();
  changed('n');
  for (let turn = 0; turn < 50 && readNoteText(open.doc).text !== 'one\ntwo'; turn++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(readNoteText(open.doc).text, 'one\ntwo');
  await open.close();
  assert.equal(await b.pending(), 0);
});

test('a copied note’s text uploads without being edited', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  await a.notes.create({ id: 'n', title: 'Week 1', moduleId: null, folderId: null });
  await a.edit(addLine('Hello'));
  await a.release(); await a.sync();
  const store = await createRecordDocumentStore(a.db, scope);
  await a.db.transaction(tx => copyItemsIn(tx, store, scope, [{ type: 'note', id: 'n' }], { moduleId: null }, createPlacement(new Set(), [])));
  await a.sync();
  assert.equal(noteVersions(cloud).length, 2);
  assert.equal(await a.pending(), 0);
});

test('capturing gives the same version until the text changes', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  assert.equal(await a.versions.capture('n', 'before-restore'), null);
  await a.edit(addLine('Hello'));
  const first = await a.versions.capture('n', 'before-restore');
  assert.equal(await a.versions.capture('n', 'edit'), first);
  await a.edit(addLine('again'));
  assert.notEqual(await a.versions.capture('n', 'edit'), first);
  await a.sync();
  assert.equal(noteVersions(cloud).length, 2);
});

// The whole app path: Sync now over a managed database, whose operations queue behind each other.
async function appDevice(cloud: FakeDrive, uploadFiles?: () => Promise<{ more: boolean }>) {
  const db = await newDatabase();
  const managedDatabase = createManagedDatabase(async () => db);
  const name = `note-app-${names++}`;
  const tasks = createTaskRepository(name, { managedDatabase });
  const grant: GoogleGrant = { accessToken: 'tok', expiresAt: Date.now() + 3_600_000, account: { sub: 'account-a', email: 'a@x.com' } };
  const sync = createSyncNow({ account: { grant: () => grant, reportRejected: async () => {} }, managedDatabase, openTransport: async () => cloud, uploadFiles,
    countRecords: async () => ({ tasks: await tasks.count(), events: 0, handbooks: 0 }) });
  const text = createNoteTextStore(db);
  return { db, sync, text, notes: createNoteRepository(name, { managedDatabase }), pending: () => managedDatabase.run(countPendingUploads),
    shown: async (id: string) => textOf((await text.load(id)).update) };
}
const newNote = (id: string) => ({ id, title: id, moduleId: null, folderId: null });

test('Sync now and disconnecting upload every waiting note, and an automatic sync leaves them', async () => {
  const cloud = new FakeDrive(), a = await appDevice(cloud);
  await a.text.append('n', paragraphUpdate('Hello'), 1);
  await a.sync.sync();
  assert.equal(noteVersions(cloud).length, 0);
  assert.equal(await a.pending(), 1);
  await a.sync.syncAll();
  assert.equal(noteVersions(cloud).length, 1);
  await a.text.append('p', paragraphUpdate('Bye'), 1);
  assert.deepEqual(await runFinalSync({ sync: a.sync, pendingUploads: a.pending, canSync: () => true }), { ok: true });
  assert.equal(noteVersions(cloud).length, 2);
});

test('disconnecting during an automatic sync still uploads waiting text', async () => {
  const cloud = new FakeDrive(), a = await appDevice(cloud);
  await a.notes.create(newNote('n'));
  await a.text.append('n', paragraphUpdate('Hello'), 1);
  let final: Promise<unknown> | undefined;
  // Discovery of the note's own record comes after note uploads were chosen.
  cloud.beforeDownload = async () => {
    cloud.beforeDownload = undefined;
    final = runFinalSync({ sync: a.sync, pendingUploads: a.pending, canSync: () => true });
    await new Promise(resolve => setTimeout(resolve, 10));
  };
  await a.sync.sync();
  assert.deepEqual(await final, { ok: true });
  assert.equal(noteVersions(cloud).length, 1);
});

test('disconnecting while files upload still uploads waiting text', async () => {
  const cloud = new FakeDrive();
  let final: Promise<unknown> | undefined;
  const a = await appDevice(cloud, async () => {
    final ??= runFinalSync({ sync: a.sync, pendingUploads: a.pending, canSync: () => true });
    await new Promise(resolve => setTimeout(resolve, 10));
    return { more: false };
  });
  await a.text.append('n', paragraphUpdate('Hello'), 1);
  await a.sync.sync();
  assert.deepEqual(await final, { ok: true });
  assert.equal(noteVersions(cloud).length, 1);
});

test('merging into the account’s data brings the notes’ text', async () => {
  const cloud = new FakeDrive(), a = await appDevice(cloud), b = await appDevice(cloud);
  await a.notes.create(newNote('a'));
  await a.text.append('a', paragraphUpdate('from a'), 1);
  await a.sync.syncAll();
  await b.notes.create(newNote('b'));
  await b.text.append('b', paragraphUpdate('from b'), 1);
  await b.sync.sync();
  const offer = b.sync.getState();
  assert.ok(offer.status === 'merge-offer' && offer.cloud !== null);
  await b.sync.merge(offer.claimId);
  assert.equal(b.sync.getState().status, 'done');
  await a.sync.sync();
  assert.equal(await a.shown('b'), 'from b');
  assert.equal(await b.shown('b'), 'from b');
  assert.equal(await b.shown('a'), 'from a');
  assert.equal(await b.pending(), 0);
});

test('merging twice adds a note’s text once', async () => {
  const cloud = new FakeDrive(), a = await appDevice(cloud), b = await appDevice(cloud);
  await a.sync.sync();
  await b.notes.create(newNote('b'));
  await b.text.append('b', paragraphUpdate('from b'), 1);
  const local = await readLocalScope(b.db);
  await mergeIntoCloudDataset(b.db, cloud, cloud.claims[0].id);
  await b.db.execute('UPDATE app_data SET id = ?, generation = ?', [local.appDataId, local.generation]);
  await mergeIntoCloudDataset(b.db, cloud, cloud.claims[0].id);
  assert.equal(await b.shown('b'), 'from b');
  assert.deepEqual((await b.db.query('SELECT local_edits FROM note_bodies')).map(row => row.local_edits), [1, 1]);
});

test('waiting text counts as not synced', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  assert.equal(await a.pending(), 0);
  await a.edit(addLine('Hello'));
  await a.edit(addLine('again'));
  assert.equal(await a.pending(), 1);
});
