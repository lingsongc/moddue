// The versions behind a record's conflicts: the conflicting values grouped by the device's run of changes that made them,
// with when it last changed them and whether that was on this device.
import * as A from '@automerge/automerge';
import type { SqlExecutor } from '../data/sqlite/sqlTypes';
import { canonicalJson, decodeBytes } from './encoding';
import type { RecordScope } from './localRecords';
import { loadRecordDocument, projectRecordDocument, type RecordDocument, type RecordEdit, type RecordView } from './recordDocument';
import type { RecordType } from './recordKinds';

export type RecordVersion = {
  /** A value for every conflicting field; one this version never changed has the value shown now. */
  fields: Record<string, unknown>;
  /** When the version was last changed, in seconds, by the clock of the device that changed it. */
  changedAt: number;
  isThisDevice: boolean;
};

export async function readRecordVersions(executor: SqlExecutor, scope: RecordScope, type: RecordType, bytes: Uint8Array): Promise<RecordVersion[]> {
  const doc = loadRecordDocument(type, bytes);
  const { record, conflicts } = projectRecordDocument(type, doc);
  const names = Object.keys(conflicts);
  if (names.length === 0) return [];
  const changes = A.getAllChanges(doc).map(change => A.decodeChange(change));
  const byHash = new Map(changes.map(change => [change.hash, change]));
  // A value's operation ID is its position in its writer's changes. Every ID and hash here comes from this document's own
  // changes, so the lookups always find one.
  const changeOf = (operationId: string) => {
    const [counter, actor] = operationId.split('@');
    return changes.find(change => change.actor === actor && change.startOp <= Number(counter) && Number(counter) < change.startOp + change.ops.length)!.hash;
  };
  const histories = new Map<string, Set<string>>();
  const historyOf = (hash: string) => {
    let history = histories.get(hash);
    if (!history) {
      history = new Set([hash]);
      for (const seen of history) for (const dep of byHash.get(seen)?.deps ?? []) history.add(dep);
      histories.set(hash, history);
    }
    return history;
  };

  const writes = names.flatMap(field => Object.entries(A.getConflicts(doc, field) ?? {})
    .map(([operationId, value]) => ({ field, hash: changeOf(operationId), value: canonicalJson(value) })));
  const versionAt = (hash: string) => {
    const history = historyOf(hash), then = A.toJS(A.view(doc, [hash]));
    const fields = Object.fromEntries(names.map(field => [field,
      writes.some(write => write.field === field && history.has(write.hash)) ? then[field] : (record as Record<string, unknown>)[field]]));
    const { deps, time } = byHash.get(hash)!;
    return { hash, deps, fields, changedAt: time };
  };
  // Each device's latest conflicting change stands for everything it had changed by then.
  const hashes = [...new Set(writes.map(write => write.hash))];
  const versions = hashes.filter(hash => !hashes.some(other => other !== hash && historyOf(other).has(hash))).map(versionAt);
  // A change made after seeing a conflict holds only one of its values, so the others get a version of their own.
  for (const { field, hash, value } of writes) {
    if (!versions.some(version => canonicalJson(version.fields[field]) === value)) versions.push(versionAt(hash));
  }

  const local = await localChanges(executor, scope, type, doc, versions);
  const distinct = new Map<string, RecordVersion>();
  for (const { hash, deps: _, ...version } of versions) {
    const key = canonicalJson(version.fields), isThisDevice = local.has(hash);
    if (!distinct.has(key) || isThisDevice) distinct.set(key, { ...version, isThisDevice });
  }
  return [...distinct.values()].sort((left, right) => Number(right.isThisDevice) - Number(left.isThisDevice)
    || right.changedAt - left.changedAt || (canonicalJson(left.fields) < canonicalJson(right.fields) ? -1 : 1));
}

// Which of the changes were saved here. A save's receipt can also list another device's change it landed beside, so its own
// is the one made from the version its form showed, with the values it asked for.
async function localChanges(executor: SqlExecutor, { appDataId, generation }: RecordScope, type: RecordType, doc: RecordDocument,
  versions: { hash: string; deps: string[] }[]): Promise<Set<string>> {
  const receipts = await executor.query('SELECT intent, result FROM sync_record_receipts WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?',
    [appDataId, generation, type, doc.id]);
  const local = new Set<string>();
  for (const receipt of receipts) {
    const { heads } = JSON.parse(String(receipt.result)) as RecordView;
    const candidates = versions.filter(version => heads.includes(version.hash));
    if (candidates.length === 0) continue;
    const { command } = JSON.parse(String(receipt.intent)) as { command: { context?: string; edit?: RecordEdit } };
    if (!command.context || command.edit?.kind !== 'patch') continue;
    const context = canonicalJson(A.getHeads(loadRecordDocument(type, decodeBytes(command.context))).sort());
    const asked = Object.entries(command.edit.fields);
    for (const { hash, deps } of candidates) {
      const then: Record<string, unknown> = A.toJS(A.view(doc, [hash]));
      if (canonicalJson([...deps].sort()) === context && asked.every(([field, value]) => canonicalJson(then[field]) === canonicalJson(value))) local.add(hash);
    }
  }
  return local;
}
