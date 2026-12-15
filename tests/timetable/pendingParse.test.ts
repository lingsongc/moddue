import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { clearPendingParse, loadPendingParse, savePendingParse } from '../../src/shared/features/timetable/pendingParse';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingDraft';

const draft: ParsingDraft = {
  draftVersion: 1,
  modules: [{ code: 'CS2030S', name: null, slots: [{
    weekday: 'MON', startTime: '10:00', endTime: '12:00', location: null, sessionType: null, classNumber: null, weekPattern: null,
  }] }],
};

function stubStorage(store = new Map<string, string>(), refuse = false) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { if (refuse) throw new Error('storage refused'); store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  } });
  return store;
}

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
