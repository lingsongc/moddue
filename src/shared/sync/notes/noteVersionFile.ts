// Note version file format for Drive: one full copy of a note's text, and the checks every incoming copy passes before it
// is merged. The rules are in docs/schemas/drive-transport.md.
import * as v from 'valibot';
import * as Y from 'yjs';
import type { DriveScope } from '../drive/driveTransport';
import { bytesDigest, checkSize, SnapshotError, type SnapshotLimits } from '../drive/recordSnapshot';
import { canonicalJson, decodeBytes, encodeBytes } from '../encoding';

export const versionReasons = ['edit', 'before-markdown', 'before-restore', 'before-merge'] as const;
export type VersionReason = typeof versionReasons[number];
export type NoteVersion = { versionId: string; noteId: string; savedAt: string; reason: VersionReason; contentVersion: number; state: Uint8Array };

const idSchema = v.pipe(v.string(), v.trim(), v.nonEmpty());
const supportedSchema = v.object({ version: v.literal(1), encoding: v.literal('yjs-13-v2') });
const fileSchema = v.strictObject({
  ...supportedSchema.entries,
  publicationId: v.string(),
  appDataId: v.string(),
  generation: v.number(),
  versionId: idSchema,
  noteId: idSchema,
  savedAt: v.pipe(v.string(), v.check(isTimestamp)),
  reason: v.picklist(versionReasons),
  contentVersion: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  stateLength: v.number(),
  digest: v.string(),
  state: v.string(),
});

export async function encodeNoteVersion(fileId: string, scope: DriveScope, version: NoteVersion, limits: SnapshotLimits): Promise<string> {
  const { state, ...fields } = version;
  checkSize(state.length, limits.nativeBytes);
  checkComplete(state);
  const body = canonicalJson({
    version: 1, encoding: 'yjs-13-v2', publicationId: fileId, appDataId: scope.appDataId, generation: scope.generation,
    ...fields, stateLength: state.length, digest: await bytesDigest(state), state: encodeBytes(state),
  });
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  return body;
}

export async function decodeNoteVersion(body: string, fileId: string, scope: DriveScope, limits: SnapshotLimits): Promise<NoteVersion> {
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  let value: unknown;
  try { value = JSON.parse(body); } catch { throw new SnapshotError('invalid'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SnapshotError('invalid');
  if (!v.is(supportedSchema, value)) throw new SnapshotError('unsupported');
  if (!v.is(fileSchema, value) || value.publicationId !== fileId || value.appDataId !== scope.appDataId
    || value.generation !== scope.generation) throw new SnapshotError('invalid');
  let state: Uint8Array;
  try { state = decodeBytes(value.state); } catch { throw new SnapshotError('invalid'); }
  checkSize(state.length, limits.nativeBytes);
  if (value.stateLength !== state.length || value.digest !== await bytesDigest(state)) throw new SnapshotError('invalid');
  checkComplete(state);
  const { versionId, noteId, savedAt, reason, contentVersion } = value;
  return { versionId, noteId, savedAt, reason, contentVersion, state };
}

// Text that needs edits it doesn't include can't be shown as a version, and would stay invisible once merged.
function checkComplete(state: Uint8Array): void {
  const doc = new Y.Doc();
  try {
    Y.applyUpdateV2(doc, state);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new SnapshotError('invalid');
  } catch {
    throw new SnapshotError('invalid');
  } finally {
    doc.destroy();
  }
}

function isTimestamp(value: string): boolean {
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}
