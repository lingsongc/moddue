import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { compareOperationClocks, decodeTaskOperation } from '../../src/sync/taskOperation';
import { create, device, patch, raw, time, uuid } from './fixtures';

test('complete creates and sparse patches decode without altering input values', () => {
  for (const operation of [create(), patch(2, { title: ' New title ' }), patch(3, { category: 'future-category' })]) {
    const result = decodeTaskOperation(raw(operation));
    assert.equal(result.kind, 'valid');
    if (result.kind === 'valid') assert.deepEqual(result.operation, operation);
  }
});

test('wire schema carries executable create and patch examples', () => {
  const schema = JSON.parse(readFileSync(new URL('../../docs/schemas/task-operation.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.examples?.length, 2);
  for (const example of schema.examples) assert.equal(decodeTaskOperation(raw(example)).kind, 'valid');
});

test('canonical replay ignores object-key and causal-base ordering', () => {
  const operation = patch(3, { title: 'Resolved', status: 'done' }, [uuid(2), uuid(1)]);
  const reordered = { ...operation, fields: { status: operation.fields.status,
    title: { value: 'Resolved', bases: [uuid(1), uuid(2)] } } };
  const a = decodeTaskOperation(raw(operation));
  const b = decodeTaskOperation(raw(reordered));
  assert.equal(a.kind, 'valid'); assert.equal(b.kind, 'valid');
  if (a.kind === 'valid' && b.kind === 'valid') assert.equal(a.canonical, b.canonical);
});

const badInputs: [string, () => unknown][] = [
  ['invalid status', () => ({ ...patch(2, {}), fields: { status: { value: 'complete', bases: [uuid(1)] } } })],
  ['empty patch', () => patch(2, {})],
  ['blank title', () => patch(2, { title: '  ' })],
  ['identity patch', () => ({ ...patch(2, {}), fields: { id: { value: 'other', bases: [] } } })],
  ['extra envelope', () => ({ ...create(), surprise: true })],
  ['extra field entry', () => ({ ...patch(2, {}), fields: { title: { value: 'a', bases: [uuid(1)], surprise: true } } })],
  ['repeated bases', () => patch(2, { title: 'a' }, [uuid(1), uuid(1)])],
  ['self base', () => patch(2, { title: 'a' }, [uuid(2)])],
  ['partial create', () => ({ ...create(), fields: { title: { value: 'a', bases: [] } } })],
  ['create lifecycle base', () => ({ ...create(), lifecycleBase: [uuid(3)] })],
  ['missing patch create', () => ({ ...patch(2, { title: 'a' }), lifecycleBase: [] })],
  ['inconsistent deadline', () => patch(2, { deadline: { instant: '2026-11-22T00:00:00Z', originalTimezone: 'UTC', enteredDate: '2026-11-23', enteredTime: '00:00' } })],
  ['invalid sequence', () => ({ ...create(), seq: 0 })],
  ['invalid UUID', () => ({ ...create(), opId: 'bad' })],
];
for (const [name, input] of badInputs) test(`decoder rejects ${name}`, () => {
  assert.equal(decodeTaskOperation(raw(input())).kind, 'invalid');
});

test('unsupported formats retain original input; malformed JSON is invalid', () => {
  for (const change of [{ schemaVersion: 2 }, { entityType: 'note' }, { kind: 'delete' }]) {
    const json = '  ' + raw({ ...create(), ...change });
    assert.deepEqual(decodeTaskOperation(json), { kind: 'unsupported', raw: json, reason: 'unsupported-format' });
  }
  assert.equal(decodeTaskOperation('{').kind, 'invalid');
  assert.equal(decodeTaskOperation('null').kind, 'invalid');
});

test('clock ordering compares numeric counters then ordinal devices, ignoring editedAt', () => {
  const a = { ...create(), clock: `${time}/2/${device}` };
  const b = { ...create(2), clock: `${time}/10/${device}`, editedAt: '2000-01-01T00:00:00.000Z' };
  assert.equal(compareOperationClocks(a, b), -1);
  assert.equal(compareOperationClocks(b, a), 1);
  assert.equal(compareOperationClocks(a, a), 0);
  assert.equal(compareOperationClocks({ ...a, deviceId: uuid(899), clock: `${time}/2/${uuid(899)}` }, a), -1);
  assert.equal(compareOperationClocks({ ...a, clock: `2026-11-23T00:00:00.000Z/0/${device}` }, b), 1);
});

test('malformed, overflowed and noncanonical clock metadata is invalid', () => {
  for (const clock of [`2026-02-30T00:00:00.000Z/0/${device}`, `${time}/02/${device}`,
    `${time}/9007199254740992/${device}`, `${time}/1/${uuid(901)}`, `${time}/-1/${device}`]) {
    assert.equal(decodeTaskOperation(raw({ ...create(), clock })).kind, 'invalid', clock);
  }
  assert.equal(decodeTaskOperation(raw({ ...create(), editedAt: '2026-02-30T00:00:00.000Z' })).kind, 'invalid');
});
