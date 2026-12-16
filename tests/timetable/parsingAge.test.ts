import { strict as assert } from 'node:assert';
import { test } from 'node:test';

function stubStorage(store = new Map<string, string>(), refuse = false) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => { if (refuse) throw new Error('storage refused'); return store.get(key) ?? null; },
    setItem: (key: string, value: string) => { if (refuse) throw new Error('storage refused'); store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  } });
  return store;
}

// Each test imports a fresh copy, so an answer kept for one page doesn't leak into the next.
const freshModule = () => import(`../../src/shared/features/timetable/parsingAge?case=${Math.random()}`) as Promise<typeof import('../../src/shared/features/timetable/parsingAge')>;

test('nobody is confirmed as 18 or older on a new device', async () => {
  stubStorage();
  const { loadAdultConfirmed } = await freshModule();
  assert.equal(loadAdultConfirmed(), false);
});

test('a confirmation is remembered on this device, and unticking forgets it', async () => {
  const store = stubStorage();
  (await freshModule()).saveAdultConfirmed(true);
  assert.equal((await freshModule()).loadAdultConfirmed(), true);
  (await freshModule()).saveAdultConfirmed(false);
  assert.equal((await freshModule()).loadAdultConfirmed(), false);
  assert.equal(store.size, 0);
});

test('a confirmation storage refuses still holds while the page is open', async () => {
  stubStorage(new Map(), true);
  const { loadAdultConfirmed, saveAdultConfirmed } = await freshModule();
  saveAdultConfirmed(true);
  assert.equal(loadAdultConfirmed(), true);
});

test('an earlier under-18 answer or any other stored value is not a confirmation', async () => {
  for (const value of ['under18', 'maybe']) {
    stubStorage(new Map([['moddue-parsing-age', value]]));
    assert.equal((await freshModule()).loadAdultConfirmed(), false, value);
  }
});
