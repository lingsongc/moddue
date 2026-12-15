import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UsageLedger, type UsageLimits, type UsageStorage } from '../../worker/usageLedger';

const limits: UsageLimits = { perDevice: 5, perNetwork: 20, neuronCap: 8000 };

function memoryStorage(): UsageStorage & { keys(): string[] } {
  const values = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => values.get(key) as T | undefined,
    put: async (key, value) => { values.set(key, value); },
    deleteAll: async () => { values.clear(); },
    keys: () => [...values.keys()],
  };
}

test('a device gets five parses a day', async () => {
  const ledger = new UsageLedger(memoryStorage());
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits }), { ok: true });
  }
  assert.deepEqual(await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits }), { ok: false, limit: 'device' });
  assert.deepEqual(await ledger.reserve({ day: '2026-12-15', deviceKey: 'd2', networkKey: 'n1', limits }), { ok: true });
});

test('one network gets twenty parses a day across its devices', async () => {
  const ledger = new UsageLedger(memoryStorage());
  for (let i = 0; i < 20; i++) {
    assert.equal((await ledger.reserve({ day: '2026-12-15', deviceKey: `d${i}`, networkKey: 'n1', limits })).ok, true);
  }
  assert.deepEqual(await ledger.reserve({ day: '2026-12-15', deviceKey: 'new', networkKey: 'n1', limits }), { ok: false, limit: 'network' });
  assert.equal((await ledger.reserve({ day: '2026-12-15', deviceKey: 'new', networkKey: 'n2', limits })).ok, true);
});

test('a refused parse does not use up the device or network allowance', async () => {
  const ledger = new UsageLedger(memoryStorage());
  const small = { ...limits, perNetwork: 1 };
  await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits: small });
  assert.equal((await ledger.reserve({ day: '2026-12-15', deviceKey: 'd2', networkKey: 'n1', limits: small })).ok, false);
  assert.equal((await ledger.reserve({ day: '2026-12-15', deviceKey: 'd2', networkKey: 'n2', limits: small })).ok, true);
});

test('parsing stops for everyone once the day reaches the neuron cap', async () => {
  const ledger = new UsageLedger(memoryStorage());
  await ledger.recordNeurons('2026-12-15', 8000);
  assert.deepEqual(await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits }), { ok: false, limit: 'service' });
});

test('without a neuron cap, usage does not stop parsing', async () => {
  const ledger = new UsageLedger(memoryStorage());
  await ledger.recordNeurons('2026-12-15', 50_000);
  assert.equal((await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits: { ...limits, neuronCap: null } })).ok, true);
});

test('a new day forgets the previous day\'s devices, networks and neurons', async () => {
  const storage = memoryStorage();
  const ledger = new UsageLedger(storage);
  for (let i = 0; i < 5; i++) await ledger.reserve({ day: '2026-12-15', deviceKey: 'd1', networkKey: 'n1', limits });
  await ledger.recordNeurons('2026-12-15', 8000);
  assert.equal((await ledger.reserve({ day: '2026-12-16', deviceKey: 'd1', networkKey: 'n1', limits })).ok, true);
  assert.deepEqual(storage.keys().sort(), ['day', 'device:d1', 'network:n1']);
});
