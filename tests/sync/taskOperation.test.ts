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

test('version 1 wire schema carries executable examples for every task operation kind', () => {
  const schema = JSON.parse(readFileSync(new URL('../../docs/schemas/task-operation.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.examples?.length, 4);
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.deepEqual(schema.properties.kind.enum, ['create', 'patch', 'delete', 'restore']);
  for (const kind of ['delete', 'restore']) {
    const branch = schema.oneOf.find((entry: { properties: { kind: { const: string } } }) => entry.properties.kind.const === kind);
    assert.equal(branch.properties.fields.maxProperties, 0);
    assert.equal(branch.properties.lifecycleBase.minItems, 1);
  }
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
  for (const change of [{ schemaVersion: 2 }, { entityType: 'note' }, { kind: 'noteUpdate' }]) {
    const json = '  ' + raw({ ...create(), ...change });
    assert.deepEqual(decodeTaskOperation(json), { kind: 'unsupported', raw: json, reason: 'unsupported-format' });
  }
  assert.equal(decodeTaskOperation('{').kind, 'invalid');
  assert.equal(decodeTaskOperation('null').kind, 'invalid');
});

test('delete and restore decode with empty fields', () => {
  for (const kind of ['delete', 'restore']) {
    const operation = { ...create(3), kind, lifecycleBase: [uuid(2), uuid(1)], fields: {} };
    const decoded = decodeTaskOperation(raw(operation));
    assert.equal(decoded.kind, 'valid');
  }
});

test('lifecycle operations reject field writes and malformed bases', () => {
  for (const kind of ['delete', 'restore']) {
    const operation = { ...create(3), kind, lifecycleBase: [uuid(1)], fields: {} };
    for (const change of [
      { fields: undefined }, { fields: create().fields }, { lifecycleBase: [] },
      { lifecycleBase: [uuid(1), uuid(1)] }, { lifecycleBase: [uuid(3)] }, { observedBase: [uuid(1)] },
    ]) assert.equal(decodeTaskOperation(raw({ ...operation, ...change })).kind, 'invalid');
  }
});

test('lifecycle replay ignores base ordering', () => {
  const operation = { ...create(3), kind: 'restore', fields: {}, lifecycleBase: [uuid(2), uuid(1)] };
  const a = decodeTaskOperation(raw(operation));
  const b = decodeTaskOperation(raw({ ...operation, lifecycleBase: [uuid(1), uuid(2)] }));
  assert.equal(a.kind, 'valid'); assert.equal(b.kind, 'valid');
  if (a.kind === 'valid' && b.kind === 'valid') assert.equal(a.canonical, b.canonical);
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
