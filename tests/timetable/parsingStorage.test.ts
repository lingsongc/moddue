import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingContract';
import { clearPendingParse, loadPendingParse, parsingDeviceId, savePendingParse } from '../../src/shared/features/timetable/parsingStorage';

function stubStorage(store = new Map<string, string>(), refuse = false) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => { if (refuse) throw new Error('storage refused'); return store.get(key) ?? null; },
    setItem: (key: string, value: string) => { if (refuse) throw new Error('storage refused'); store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  } });
  return store;
}

// Each age test imports a fresh copy, so an answer kept for one page doesn't leak into the next.
const freshModule = () => import(`../../src/shared/features/timetable/parsingStorage?case=${Math.random()}`) as Promise<typeof import('../../src/shared/features/timetable/parsingStorage')>;

const draft: ParsingDraft = {
  draftVersion: 1,
  modules: [{ code: 'CS2030S', name: null, slots: [{
    weekday: 'MON', startTime: '10:00', endTime: '12:00', location: null, sessionType: null, classNumber: null, weekPattern: null,
  }] }],
};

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

test('a device keeps the same ID, which the parsing service accepts', () => {
  stubStorage(new Map());
  const first = parsingDeviceId();
  assert.match(first, /^[A-Za-z0-9_-]{16,128}$/);
  assert.equal(parsingDeviceId(), first);
});

test('an ID saved earlier is used again, as after a restart', () => {
  stubStorage(new Map([['moddue-parsing-device-id', 'saved-device-id-0123456789']]));
  assert.equal(parsingDeviceId(), 'saved-device-id-0123456789');
});

test('when storage refuses, the ID still stays the same while the page is open', () => {
  stubStorage(new Map(), true);
  assert.equal(parsingDeviceId(), parsingDeviceId());
});

test('a parsed timetable comes back for the Handbook it was read for, and only that one', () => {
  stubStorage();
  assert.equal(savePendingParse('handbook-a', draft), true);
  assert.deepEqual(loadPendingParse('handbook-a'), draft);
  assert.equal(loadPendingParse('handbook-b'), null);
});

test('a cleared timetable is gone', () => {
  stubStorage();
  savePendingParse('handbook-a', draft);
  clearPendingParse();
  assert.equal(loadPendingParse('handbook-a'), null);
});

test('stored text that is not a valid draft is ignored', () => {
  const store = stubStorage();
  for (const stored of ['not json', JSON.stringify({ handbookId: 'handbook-a', draft: { draftVersion: 2, modules: [] } }), JSON.stringify({ draft })]) {
    store.set('moddue-pending-timetable-parse', stored);
    assert.equal(loadPendingParse('handbook-a'), null);
  }
});

test('storage that refuses is reported when saving and treated as empty when reading', () => {
  stubStorage(new Map(), true);
  assert.equal(savePendingParse('handbook-a', draft), false);
  assert.equal(loadPendingParse('handbook-a'), null);
  assert.doesNotThrow(clearPendingParse);
});
