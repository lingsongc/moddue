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

test('the age question is unanswered on a new device', async () => {
  stubStorage();
  const { loadParsingAge } = await freshModule();
  assert.equal(loadParsingAge(), null);
});

test('an answer is remembered on this device, including under 18', async () => {
  const store = stubStorage();
  const first = await freshModule();
  first.saveParsingAge('under18');
  const later = await freshModule();
  assert.equal(later.loadParsingAge(), 'under18');
  assert.equal(store.size, 1);
});

test('an answer storage refuses still holds while the page is open', async () => {
  stubStorage(new Map(), true);
  const { loadParsingAge, saveParsingAge } = await freshModule();
  saveParsingAge('adult');
  assert.equal(loadParsingAge(), 'adult');
});

test('a stored value that is not an answer counts as unanswered', async () => {
  stubStorage(new Map([['moddue-parsing-age', 'maybe']]));
  const { loadParsingAge } = await freshModule();
  assert.equal(loadParsingAge(), null);
});
