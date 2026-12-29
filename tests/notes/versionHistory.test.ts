import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRestore, restoreVersion, versionDoc } from '../../src/shared/features/notes/editor/restoreVersion';
import { readNoteText } from '../../src/shared/sync/notes/noteText';
import { versionHistory } from '../../src/shared/sync/notes/versionHistory';
import type { VersionReason } from '../../src/shared/sync/notes/noteVersionFile';
import { lines, noteDevice, noteSchema, shown, write } from '../helpers/openNotes';

const minute = 60_000, hour = 60 * minute, day = 24 * hour;
const now = Date.UTC(2026, 11, 24, 12, 30);
const row = (versionId: string, savedAt: number, reason: VersionReason = 'edit') => ({ versionId, savedAt, reason, contentVersion: 1 });
const listed = (rows: ReturnType<typeof row>[]) => versionHistory(rows, now).map(version => version.versionId);
type Device = Awaited<ReturnType<typeof noteDevice>>;
const previews = async ({ versions, history }: Device) => {
  const texts: string[] = [];
  for (const { versionId } of await history()) texts.push(readNoteText(versionDoc(await versions.state(versionId))).text);
  return texts;
};

test('one edit an hour is shown, and every saved-before version', () => {
  assert.deepEqual(listed([row('early', now - 25 * minute), row('markdown', now - 20 * minute, 'before-markdown'),
    row('restore', now - 15 * minute, 'before-restore'), row('late', now - 5 * minute), row('last hour', now - 40 * minute)]),
  ['late', 'restore', 'markdown', 'last hour']);
});

test('versions older than 30 days aren’t shown, and one from a clock that ran ahead counts as now', () => {
  assert.deepEqual(listed([row('old', now - 30 * day - 1), row('kept', now - 30 * day), row('ahead', now + 3 * hour), row('now', now)]), ['ahead', 'kept']);
});

test('the same history shows on two synced devices, whatever order the versions arrived in', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const [left, right] = [await a.open(), await b.open()];
  write(left, lines('from a'));
  await left.flush();
  await b.versions.capture('n', 'edit');
  write(right, lines('from b'));
  await right.flush();
  await right.saveVersion('before-markdown');
  await a.sendTo(b);
  await b.sendTo(a);
  assert.ok((await a.history()).length >= 2);
  assert.deepEqual(await a.history(), await b.history());
  assert.equal(shown(left), shown(right));
});

test('restoring keeps the text it replaced as a version, syncs, and Undo takes it back', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const [session, other] = [await a.open(), await b.open()];
  write(session, lines('first', 'kept'));
  await session.saveVersion('edit');
  const [{ versionId }] = await a.history();
  a.clock.now += hour;
  write(session, lines('second', 'kept', 'more'));
  const { undo } = await restoreVersion(session, await a.versions.state(versionId), noteSchema);
  assert.equal(shown(session), 'first\nkept');
  const [replaced] = await a.history();
  assert.equal(replaced.reason, 'before-restore');
  assert.deepEqual(await previews(a), ['second\nkept\nmore', 'first\nkept']);
  await a.sendTo(b);
  assert.equal(shown(other), 'first\nkept');
  undo();
  assert.equal(shown(session), 'second\nkept\nmore');
  await a.sendTo(b);
  assert.equal(shown(other), 'second\nkept\nmore');
});

test('restoring keeps text typed on another device meanwhile', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const [session, other] = [await a.open(), await b.open()];
  write(session, lines('first'));
  await session.saveVersion('edit');
  const [{ versionId }] = await a.history();
  write(session, lines('first', 'second'));
  await a.sendTo(b);
  write(other, lines('first', 'second', 'typed elsewhere'));
  await other.flush();
  await restoreVersion(session, await a.versions.state(versionId), noteSchema);
  await b.sendTo(a);
  assert.equal(shown(session), 'first\ntyped elsewhere');
});

test('text that arrives while the replaced text is being saved is kept', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const session = await a.open(), other = await b.open();
  write(session, lines('first'));
  await session.saveVersion('edit');
  const [{ versionId }] = await a.history();
  write(session, lines('first', 'second'));
  await a.sendTo(b);
  write(other, lines('first', 'second', 'arrived'));
  await other.flush();
  await restoreVersion({ ...session, saveVersion: async reason => { await session.saveVersion(reason); await b.sendTo(a); } }, await a.versions.state(versionId), noteSchema);
  assert.equal(shown(session), 'first\narrived');
});

test('a version saved before a risky change stays listed, though an ordinary one already held its text', async () => {
  const a = await noteDevice();
  const session = await a.open();
  write(session, lines('one'));
  await session.saveVersion('edit');
  await session.saveVersion('before-restore');
  await session.saveVersion('before-restore');
  a.clock.now += minute;
  write(session, lines('two'));
  await session.saveVersion('edit');
  await a.db.execute('UPDATE note_versions SET uploaded = 1');
  await a.versions.tidy();
  assert.deepEqual(await previews(a), ['two', 'one']);
});

test('offline, versions from another device can still be previewed', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const session = await a.open();
  write(session, lines('from a'));
  await session.flush();
  await a.sendTo(b);
  assert.deepEqual(await previews(b), ['from a']);
});

test('without Google, history still builds hourly, also from text left when the app was closed', async () => {
  const a = await noteDevice();
  const session = await a.open();
  for (let elapsed = 0; elapsed < 3 * 60; elapsed += 10) {
    write(session, lines(`minute ${elapsed}`));
    await session.flush();
    a.clock.now += 10 * minute;
  }
  await session.close();
  assert.ok([2, 3].includes((await a.history()).length));
  a.clock.now += day;
  const again = await a.open();
  write(again, lines('next day'));
  await again.flush();
  assert.equal((await previews(a))[0], 'minute 170');
});

test('text that uploads normally gets no extra versions', async () => {
  const a = await noteDevice();
  const session = await a.open();
  write(session, lines('one'));
  await session.flush();
  a.clock.now += minute;
  write(session, lines('two'));
  await session.flush();
  assert.equal((await a.history()).length, 0);
});

test('tidying removes what no list shows, but never text waiting to upload to a connected account', async () => {
  const a = await noteDevice();
  const session = await a.open();
  for (const text of ['sent', 'waiting', 'last']) {
    write(session, lines(text));
    await session.saveVersion('edit');
    if (text === 'sent') await a.db.execute('UPDATE note_versions SET uploaded = 1');
    a.clock.now += minute;
  }
  const count = async () => (await a.db.query('SELECT id FROM note_versions')).length;
  await a.versions.tidy();
  assert.equal(await count(), 2);
  await a.db.execute("INSERT INTO connected_google_account (id, account_sub, email) VALUES (1, 'account', 'a@example.com')");
  a.clock.now += 31 * day;
  await a.versions.tidy();
  assert.equal(await count(), 2);
  await a.db.execute('DELETE FROM connected_google_account');
  await a.versions.tidy();
  assert.equal(await count(), 0);
  assert.equal(shown(await a.open()), 'last');
});

test('a version with newer content can’t be restored', async () => {
  const a = await noteDevice();
  const session = await a.open();
  write(session, lines('now'));
  await session.saveVersion('edit');
  const version = { ...await a.versions.state((await a.history())[0].versionId), contentVersion: 99 };
  assert.equal(canRestore(version), false);
  await assert.rejects(restoreVersion(session, version, noteSchema));
  assert.equal(shown(session), 'now');
});

test('restoring says when changes from another device that it replaced couldn’t be kept, and Undo brings them back', async () => {
  const [a, b] = [await noteDevice(), await noteDevice()];
  const session = await a.open(), other = await b.open();
  write(session, lines('first'));
  await session.saveVersion('edit');
  const [{ versionId }] = await a.history();
  write(session, lines('changed here'));
  await a.sendTo(b);
  write(other, lines('changed here and there'));
  await other.flush();
  const restoring = (canKeep: boolean) => async (reason: Parameters<typeof session.saveVersion>[0]) => {
    if (reason === 'before-merge' && !canKeep) throw new Error('storage is full');
    await session.saveVersion(reason);
    if (reason === 'before-restore') await b.sendTo(a);
  };
  const { undo, keptChanges } = await restoreVersion({ ...session, saveVersion: restoring(false) }, await a.versions.state(versionId), noteSchema);
  assert.equal(keptChanges, false);
  undo();
  assert.equal(shown(session), 'changed here and there');
  await b.sendTo(a);
  assert.equal((await restoreVersion({ ...session, saveVersion: restoring(true) }, await a.versions.state(versionId), noteSchema)).keptChanges, true);
});
