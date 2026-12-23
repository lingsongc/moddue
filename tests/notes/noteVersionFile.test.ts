import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import type { DriveScope } from '../../src/shared/sync/drive/driveTransport';
import { SnapshotError } from '../../src/shared/sync/drive/recordSnapshot';
import { interimSnapshotLimits as limits } from '../../src/shared/sync/drive/snapshotLimits';
import { canonicalJson, encodeBytes } from '../../src/shared/sync/encoding';
import { decodeNoteVersion, encodeNoteVersion, type NoteVersion } from '../../src/shared/sync/notes/noteVersionFile';
import { docOf, paragraphUpdate, textOf } from '../helpers/noteDocs';

const scope: DriveScope = { accountSub: 'account-a', appDataId: 'dataset-a', generation: 1 };
const version = (change: Partial<NoteVersion> = {}): NoteVersion => ({ versionId: 'v1', noteId: 'n', savedAt: '2026-12-23T08:00:00.000Z',
  reason: 'edit', contentVersion: 1, state: paragraphUpdate('Hello'), ...change });
const encode = (change?: Partial<NoteVersion>) => encodeNoteVersion('file-1', scope, version(change), limits);
const altered = async (change: Record<string, unknown>) => canonicalJson({ ...JSON.parse(await encode()), ...change });
const refused = (body: string | Promise<string>, classification: string, fileId = 'file-1', source = scope) => assert.rejects(
  async () => decodeNoteVersion(await body, fileId, source, limits),
  (error: unknown) => error instanceof SnapshotError && error.classification === classification);

test('a version comes back with the same text', async () => {
  const { state, ...fields } = await decodeNoteVersion(await encode({ reason: 'before-restore' }), 'file-1', scope, limits);
  assert.equal(textOf(state), 'Hello');
  assert.deepEqual(fields, { versionId: 'v1', noteId: 'n', savedAt: '2026-12-23T08:00:00.000Z', reason: 'before-restore', contentVersion: 1 });
});

test('changed bytes, a wrong file ID and another dataset are refused as invalid', async () => {
  await refused(altered({ state: encodeBytes(paragraphUpdate('Other')) }), 'invalid');
  await refused(encode(), 'invalid', 'file-2');
  await refused(encode(), 'invalid', 'file-1', { ...scope, appDataId: 'dataset-b' });
  await refused(encode(), 'invalid', 'file-1', { ...scope, generation: 2 });
  await refused(altered({ extra: true }), 'invalid');
  await refused(altered({ savedAt: 'yesterday' }), 'invalid');
  await refused('not json', 'invalid');
});

test('bytes that are not a Yjs document are refused as invalid', async () => {
  const state = new Uint8Array([9, 9, 9, 9]);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', state)).toHex();
  await refused(altered({ state: encodeBytes(state), stateLength: state.length, digest }), 'invalid');
});

test('a newer file format is unsupported, not invalid', async () => {
  await refused(altered({ version: 2, extra: true }), 'unsupported');
  await refused(altered({ encoding: 'yjs-14' }), 'unsupported');
});

test('newer content in this file format is accepted', async () => {
  assert.equal((await decodeNoteVersion(await encode({ contentVersion: 99 }), 'file-1', scope, limits)).contentVersion, 99);
});

test('an oversized note is reported as oversize', async () => {
  const large = { ...limits, nativeBytes: 10 };
  await assert.rejects(encodeNoteVersion('file-1', scope, version(), large), (error: unknown) => error instanceof SnapshotError && error.classification === 'oversize');
  const body = await encode();
  await assert.rejects(decodeNoteVersion(body, 'file-1', scope, large), (error: unknown) => error instanceof SnapshotError && error.classification === 'oversize');
});

test('text that needs edits it doesn’t include is refused', async () => {
  const doc = docOf(paragraphUpdate('Hello'));
  const before = Y.encodeStateVector(doc);
  const text = (doc.getXmlFragment('default').get(0) as Y.XmlElement).get(0) as Y.XmlText;
  text.insert(5, ' again');
  const addition = Y.encodeStateAsUpdateV2(doc, before);
  await assert.rejects(encode({ state: addition }), SnapshotError);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(addition))).toHex();
  await refused(altered({ state: encodeBytes(addition), stateLength: addition.length, digest }), 'invalid');
  // A deletion whose text is missing.
  let deletion: Uint8Array | undefined;
  doc.on('updateV2', (update: Uint8Array) => { deletion = update; });
  text.delete(0, 2);
  await assert.rejects(encode({ state: deletion! }), SnapshotError);
});
