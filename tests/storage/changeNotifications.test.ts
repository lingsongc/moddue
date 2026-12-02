import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notifyChange, subscribeToChanges } from '../../src/data/changeNotifications';

test('change notifications are local, scoped by database, and unsubscribe cleanly', () => {
  const events: string[] = [];
  const unsubscribe = subscribeToChanges('db-a', topic => events.push(topic));
  notifyChange('db-b', 'tasks');
  assert.deepEqual(events, []);
  notifyChange('db-a', 'tasks');
  assert.deepEqual(events, ['tasks']);
  unsubscribe();
  notifyChange('db-a', 'tasks');
  assert.deepEqual(events, ['tasks']);
});

test('a throwing listener cannot block later listeners or fail committed notification', () => {
  const events: string[] = [];
  const unsubscribeThrower = subscribeToChanges('db-throws', () => { throw new Error('view failed'); });
  const unsubscribeObserver = subscribeToChanges('db-throws', topic => events.push(topic));
  assert.doesNotThrow(() => notifyChange('db-throws', 'tasks'));
  assert.deepEqual(events, ['tasks']);
  unsubscribeThrower();
  unsubscribeObserver();
});

test('BroadcastChannel posting failure does not escape a change notification', () => {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const priorChannel = Object.getOwnPropertyDescriptor(globalThis, 'BroadcastChannel');
  class BrokenChannel {
    onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
    postMessage(): void { throw new Error('channel unavailable'); }
    close(): void {}
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'BroadcastChannel', { configurable: true, value: BrokenChannel });
  try {
    const unsubscribe = subscribeToChanges('db-broadcast-error', () => {});
    assert.doesNotThrow(() => notifyChange('db-broadcast-error', 'tasks'));
    unsubscribe();
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (priorChannel) Object.defineProperty(globalThis, 'BroadcastChannel', priorChannel);
    else Reflect.deleteProperty(globalThis, 'BroadcastChannel');
  }
});

test('a stale unsubscribe leaves a newer subscriber for the same database working', () => {
  const events: string[] = [];
  const unsubscribeA = subscribeToChanges('db-stale', () => {});
  unsubscribeA();
  const unsubscribeB = subscribeToChanges('db-stale', topic => events.push(topic));
  unsubscribeA();
  notifyChange('db-stale', 'tasks');
  assert.deepEqual(events, ['tasks']);
  unsubscribeB();
});

// Installs a fake window and BroadcastChannel for the duration of fn.
function withFakeBroadcastChannel(fn: (instances: FakeChannel[]) => void): void {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const priorChannel = Object.getOwnPropertyDescriptor(globalThis, 'BroadcastChannel');
  const instances: FakeChannel[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'BroadcastChannel', {
    configurable: true,
    value: class extends FakeChannel { constructor(name: string) { super(name); instances.push(this); } },
  });
  try {
    fn(instances);
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (priorChannel) Object.defineProperty(globalThis, 'BroadcastChannel', priorChannel);
    else Reflect.deleteProperty(globalThis, 'BroadcastChannel');
  }
}

class FakeChannel {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  posted: unknown[] = [];
  closeCalls = 0;
  constructor(readonly channelName: string) {}
  postMessage(message: unknown): void { this.posted.push(message); }
  close(): void { this.closeCalls += 1; }
}

test('calling one unsubscribe twice closes its BroadcastChannel once', () => {
  withFakeBroadcastChannel(instances => {
    const unsubscribe = subscribeToChanges('db-double-unsubscribe', () => {});
    unsubscribe();
    unsubscribe();
    assert.equal(instances.length, 1);
    assert.equal(instances[0].closeCalls, 1);
  });
});

test('cross-tab messages reach listeners of the matching database only', () => {
  withFakeBroadcastChannel(instances => {
    const events: string[] = [];
    const unsubscribeThrower = subscribeToChanges('db-tabs', () => { throw new Error('view failed'); });
    const unsubscribeObserver = subscribeToChanges('db-tabs', topic => events.push(topic));
    const channel = instances.find(instance => instance.channelName === 'moddue:db-tabs:changes');
    assert.ok(channel?.onmessage);
    channel.onmessage({ data: { databaseName: 'db-tabs', topic: 'tasks' } } as MessageEvent<unknown>);
    channel.onmessage({ data: { databaseName: 'db-other', topic: 'tasks' } } as MessageEvent<unknown>);
    channel.onmessage({ data: 'not a message' } as MessageEvent<unknown>);
    assert.deepEqual(events, ['tasks'], 'only the matching message arrives, despite a throwing listener');
    notifyChange('db-tabs', 'tasks');
    assert.deepEqual(channel.posted, [{ databaseName: 'db-tabs', topic: 'tasks' }], 'local changes are posted to other tabs');
    unsubscribeThrower();
    assert.equal(channel.closeCalls, 0, 'the channel stays open while a listener remains');
    unsubscribeObserver();
    assert.equal(channel.closeCalls, 1);
  });
});

test('notifying without a subscriber posts to other tabs and closes its channel', () => {
  withFakeBroadcastChannel(instances => {
    notifyChange('db-no-subscriber', 'tasks');
    assert.equal(instances.length, 1);
    assert.deepEqual(instances[0].posted, [{ databaseName: 'db-no-subscriber', topic: 'tasks' }]);
    assert.equal(instances[0].closeCalls, 1);
  });
});
