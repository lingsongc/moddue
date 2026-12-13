import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlineManager, QueryObserver, type QueryClient } from '@tanstack/react-query';
import { createLocalQueryClient, refreshOnChange } from '../../src/shared/data/localQueries';

// A screen reading one query, with every result it was given.
function read(client: QueryClient, queryFn: () => Promise<string>, key = 'tasks') {
  const observer = new QueryObserver(client, { queryKey: ['local', key], queryFn });
  const results = [observer.getCurrentResult()];
  const unsubscribe = observer.subscribe(result => { results.push(result); });
  const settled = async (done: (result: (typeof results)[number]) => boolean) => {
    for (let tries = 0; tries < 200; tries += 1) {
      if (done(observer.getCurrentResult())) return observer.getCurrentResult();
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(`Query did not settle: ${JSON.stringify(observer.getCurrentResult().status)}`);
  };
  return { observer, results, settled, unsubscribe };
}

function changes() {
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    notify: () => { for (const listener of listeners) listener(); },
    count: () => listeners.size,
  };
}

test('local queries load while the device is offline', async () => {
  const client = createLocalQueryClient();
  onlineManager.setOnline(false);
  try {
    const screen = read(client, async () => 'saved');
    assert.equal((await screen.settled(result => result.isSuccess)).data, 'saved');
    screen.unsubscribe();
  } finally {
    onlineManager.setOnline(true);
    client.clear();
  }
});

test('two screens reading the same data share one load', async () => {
  const client = createLocalQueryClient();
  let loads = 0;
  const load = async () => { loads += 1; return 'saved'; };
  const first = read(client, load);
  const second = read(client, load);
  await first.settled(result => result.isSuccess);
  await second.settled(result => result.isSuccess);
  assert.equal(loads, 1);
  first.unsubscribe();
  second.unsubscribe();
  client.clear();
});

test('a change refreshes the data on screen without hiding it, until the subscription ends', async () => {
  const client = createLocalQueryClient();
  const source = changes();
  const stop = refreshOnChange(client, source.subscribe);
  let value = 'old';
  const screen = read(client, async () => value);
  await screen.settled(result => result.data === 'old');
  const shown = screen.results.length;
  value = 'new';
  source.notify();
  await screen.settled(result => result.data === 'new');
  assert.ok(screen.results.slice(shown).every(result => result.data !== undefined));
  stop();
  assert.equal(source.count(), 0);
  screen.unsubscribe();
  client.clear();
});

test('a change during the first load is not lost', async () => {
  const client = createLocalQueryClient();
  const source = changes();
  const stop = refreshOnChange(client, source.subscribe);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let loads = 0;
  const screen = read(client, async () => {
    loads += 1;
    if (loads > 1) return 'new';
    await held;
    return 'old';
  });
  source.notify();
  release();
  await screen.settled(result => result.data === 'new');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(screen.observer.getCurrentResult().data, 'new');
  assert.ok(screen.results.every(result => !result.isError));
  stop();
  screen.unsubscribe();
  client.clear();
});

test('a screen left while it was refreshing shows the latest data when it is opened again', async () => {
  const client = createLocalQueryClient();
  const source = changes();
  const stop = refreshOnChange(client, source.subscribe);
  let value = 'first', held: Promise<void> | null = null;
  const load = async () => { const result = value; await held; return result; };
  const before = read(client, load);
  await before.settled(result => result.data === 'first');
  let release!: () => void;
  held = new Promise(resolve => { release = resolve; });
  value = 'second';
  source.notify();
  await new Promise(resolve => setTimeout(resolve, 10));
  before.unsubscribe();
  value = 'third';
  source.notify();
  held = null;
  release();
  await new Promise(resolve => setTimeout(resolve, 10));
  const after = read(client, load);
  assert.equal((await after.settled(result => result.data === 'third')).data, 'third');
  stop();
  after.unsubscribe();
  client.clear();
});

test('a failed load reports failure and retry loads again', async () => {
  const client = createLocalQueryClient();
  let loads = 0;
  const screen = read(client, async () => {
    loads += 1;
    if (loads === 1) throw new Error('Storage unavailable');
    return 'saved';
  });
  await screen.settled(result => result.isError);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(loads, 1);
  await screen.observer.refetch();
  assert.equal(screen.observer.getCurrentResult().data, 'saved');
  screen.unsubscribe();
  client.clear();
});
