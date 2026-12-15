import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parsingDeviceId } from '../../src/shared/features/timetable/parsingDeviceId';

function stubStorage(store: Map<string, string>, refuse = false) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { if (refuse) throw new Error('storage refused'); store.set(key, value); },
  } });
}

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
