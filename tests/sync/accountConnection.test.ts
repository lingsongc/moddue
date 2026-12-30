import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccountConnection } from '../../src/shared/sync/google/accountConnection';
import type { ConnectedAccountStore } from '../../src/shared/sync/google/connectedAccountStore';
import { GoogleSignInError, type GoogleAccount, type GoogleCredentials, type GoogleGrant } from '../../src/shared/sync/google/credentials';

const alice: GoogleAccount = { sub: 'alice', email: 'alice@x.com' };
const bob: GoogleAccount = { sub: 'bob', email: 'bob@x.com' };
const hour = 55 * 60_000;

const offlineCopy = "You're offline. Connect to the internet and try again.";
const cancelledCopy = "Google sign-in was cancelled or access wasn't allowed. Nothing on this device changed.";
const differentCopy = "That's a different Google account from the one connected here. Disconnect first to switch accounts.";

function fakeStore(initial: GoogleAccount | null = null) {
  let saved = initial;
  const store: ConnectedAccountStore & { current(): GoogleAccount | null } = {
    async read() { return saved; },
    async save(account) {
      if (saved && saved.sub !== account.sub) return false;
      saved = account;
      return true;
    },
    async clear() { saved = null; },
    current: () => saved,
  };
  return store;
}

function fakeCredentials(results: (() => Promise<GoogleGrant>)[] = []) {
  const calls = { signIn: 0, signOut: 0, rejected: [] as string[] };
  const credentials: GoogleCredentials = {
    signIn() { calls.signIn += 1; return (results.shift() ?? (() => Promise.reject(new GoogleSignInError('failed'))))(); },
    async signOut() { calls.signOut += 1; },
    async rejectGrant(grant) { calls.rejected.push(grant.accessToken); },
  };
  return { credentials, calls };
}

const grantFor = (account: GoogleAccount, token = `${account.sub}-token`, expiresAt = Date.now() + hour) =>
  () => Promise.resolve({ accessToken: token, expiresAt, account });

test('load with no stored account is disconnected', async () => {
  const connection = createAccountConnection({ credentials: fakeCredentials().credentials, store: fakeStore() });
  assert.deepEqual(connection.getState(), { status: 'loading' });
  await connection.load();
  assert.deepEqual(connection.getState(), { status: 'disconnected' });
});

test('load with a stored account asks to reconnect', async () => {
  const connection = createAccountConnection({ credentials: fakeCredentials().credentials, store: fakeStore(alice) });
  await connection.load();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
  assert.equal(connection.grant(), null);
});

test('connect saves the account and exposes the grant', async () => {
  const store = fakeStore();
  const connection = createAccountConnection({ credentials: fakeCredentials([grantFor(alice)]).credentials, store });
  await connection.load();
  await connection.connect();
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  assert.deepEqual(store.current(), alice);
  assert.equal(connection.grant()?.accessToken, 'alice-token');
  await connection.disconnect();
});

test('connect while offline does not call signIn and reports offline', async () => {
  const store = fakeStore();
  const { credentials, calls } = fakeCredentials([grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store, isOnline: () => false });
  await connection.load();
  await connection.connect();
  assert.deepEqual(connection.getState(), { status: 'disconnected', error: offlineCopy });
  assert.equal(calls.signIn, 0);
  assert.equal(store.current(), null);
});

test('cancelled sign-in leaves the stored account untouched', async () => {
  const store = fakeStore(alice);
  const connection = createAccountConnection({
    credentials: fakeCredentials([() => Promise.reject(new GoogleSignInError('cancelled'))]).credentials, store,
  });
  await connection.load();
  await connection.connect();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice, error: cancelledCopy });
  assert.deepEqual(store.current(), alice);
});

test('reconnect with a different account is refused', async () => {
  const store = fakeStore(alice);
  const { credentials, calls } = fakeCredentials([grantFor(bob)]);
  const connection = createAccountConnection({ credentials, store });
  await connection.load();
  await connection.connect();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice, error: differentCopy });
  assert.deepEqual(store.current(), alice);
  assert.equal(calls.signOut, 1);
  assert.equal(connection.grant(), null);
});

test('two quick connects start one sign-in', async () => {
  const { credentials, calls } = fakeCredentials([grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await Promise.all([connection.connect(), connection.connect()]);
  assert.equal(calls.signIn, 1);
  await connection.disconnect();
});

test('grant expires into reconnect', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const connection = createAccountConnection({
    credentials: fakeCredentials([grantFor(alice, 'tok', 1_000_000 + hour)]).credentials, store: fakeStore(),
  });
  await connection.load();
  await connection.connect();
  assert.equal(connection.getState().status, 'connected');
  t.mock.timers.tick(hour - 60_000);
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
  assert.equal(connection.grant(), null);
});

test('reportRejected drops the token and asks to reconnect', async () => {
  const { credentials, calls } = fakeCredentials([grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  await connection.reportRejected('alice-token');
  assert.deepEqual(calls.rejected, ['alice-token']);
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
  assert.equal(connection.grant(), null);
});

test('disconnect clears the stored account and token', async () => {
  const store = fakeStore();
  const { credentials, calls } = fakeCredentials([grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store });
  await connection.load();
  await connection.connect();
  await connection.disconnect();
  assert.deepEqual(connection.getState(), { status: 'disconnected' });
  assert.equal(store.current(), null);
  assert.equal(calls.signOut, 1);
  assert.equal(connection.grant(), null);
});

test('a rejection of an older token keeps the current grant', async () => {
  const { credentials, calls } = fakeCredentials([grantFor(alice, 'current')]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  await connection.reportRejected('older');
  assert.deepEqual(calls.rejected, []);
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  assert.equal(connection.grant()?.accessToken, 'current');
  await connection.disconnect();
});

test('disconnecting while a sign-in is being saved leaves the account disconnected', async () => {
  const store = fakeStore();
  const save = store.save.bind(store);
  let finishSave!: () => void;
  store.save = async account => {
    const saved = await save(account);
    await new Promise<void>(resolve => { finishSave = resolve; });
    return saved;
  };
  const connection = createAccountConnection({ credentials: fakeCredentials([grantFor(alice)]).credentials, store });
  await connection.load();
  const connecting = connection.connect();
  await flush();
  await connection.disconnect();
  finishSave();
  await connecting;
  assert.deepEqual(connection.getState(), { status: 'disconnected' });
  assert.equal(store.current(), null);
  assert.equal(connection.grant(), null);
});

test('a blocked sign-in window asks to allow pop-ups', async () => {
  const connection = createAccountConnection({
    credentials: fakeCredentials([() => Promise.reject(new GoogleSignInError('blocked'))]).credentials, store: fakeStore(),
  });
  await connection.load();
  await connection.connect();
  assert.deepEqual(connection.getState(), {
    status: 'disconnected', error: "Your browser blocked Google's sign-in window. Allow pop-ups for Moddue, then try again.",
  });
});

test('a failed disconnect keeps the account connected and reports it', async () => {
  const store = fakeStore();
  const connection = createAccountConnection({ credentials: fakeCredentials([grantFor(alice)]).credentials, store });
  await connection.load();
  await connection.connect();
  const clear = store.clear;
  store.clear = () => Promise.reject(new Error('disk'));
  await connection.disconnect();
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice, error: "Couldn't disconnect. Try again." });
  assert.equal(connection.grant()?.accessToken, 'alice-token');
  store.clear = clear;
  await connection.disconnect();
});

test('a failed disconnect of an account waiting to reconnect keeps it waiting', async () => {
  const store = fakeStore(alice);
  store.clear = () => Promise.reject(new Error('disk'));
  const connection = createAccountConnection({ credentials: fakeCredentials().credentials, store });
  await connection.load();
  await connection.disconnect();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice, error: "Couldn't disconnect. Try again." });
});

test('subscribers are notified on each state change', async () => {
  const connection = createAccountConnection({ credentials: fakeCredentials([grantFor(alice)]).credentials, store: fakeStore() });
  const seen: string[] = [];
  const unsubscribe = connection.subscribe(() => seen.push(connection.getState().status));
  await connection.load();
  await connection.connect();
  await connection.disconnect();
  unsubscribe();
  assert.deepEqual(seen, ['disconnected', 'connected', 'disconnected']);
});

test('a failed load reports it instead of staying in loading', async () => {
  const store = fakeStore();
  store.read = () => Promise.reject(new Error('no such table'));
  const connection = createAccountConnection({ credentials: fakeCredentials().credentials, store });
  await connection.load();
  assert.deepEqual(connection.getState(), {
    status: 'disconnected', error: "Couldn't check the Google account saved on this device. Try reopening the app.",
  });
});

test('connect refuses a different account stored after this page loaded', async () => {
  const store = fakeStore();
  const { credentials, calls } = fakeCredentials([grantFor(bob)]);
  const connection = createAccountConnection({ credentials, store });
  await connection.load();
  await store.save(alice);
  await connection.connect();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice, error: differentCopy });
  assert.deepEqual(store.current(), alice);
  assert.equal(calls.signOut, 1);
  assert.equal(connection.grant(), null);
});

function renewingCredentials(renewals: (() => Promise<GoogleGrant>)[], signIns: (() => Promise<GoogleGrant>)[] = []) {
  const fake = fakeCredentials(signIns);
  const renewCalls: { account: GoogleAccount; previousToken?: string }[] = [];
  fake.credentials.renewSilently = (account, previousToken) => {
    renewCalls.push({ account, previousToken });
    return (renewals.shift() ?? (() => Promise.reject(new GoogleSignInError('failed'))))();
  };
  return { ...fake, renewCalls };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('a remembered account renews silently on load', async () => {
  const { credentials, renewCalls } = renewingCredentials([grantFor(alice, 'renewed')]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice) });
  await connection.load();
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  assert.equal(connection.grant()?.accessToken, 'renewed');
  assert.deepEqual(renewCalls.map(call => call.account), [alice]);
  await connection.disconnect();
});

test('a failed silent renewal on load quietly asks to reconnect', async () => {
  const { credentials } = renewingCredentials([]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice) });
  await connection.load();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
});

test('a renewal for a different Google account is refused and stays reconnect', async () => {
  const { credentials, calls } = renewingCredentials([grantFor(bob)]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice) });
  await connection.load();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
  assert.equal(connection.grant(), null);
  assert.equal(calls.signOut, 1);
});

test('no silent renewal is tried while offline', async () => {
  const { credentials, renewCalls } = renewingCredentials([grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice), isOnline: () => false });
  await connection.load();
  assert.equal(connection.getState().status, 'reconnect');
  assert.equal(renewCalls.length, 0);
});

test('access is renewed before it expires', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const { credentials, renewCalls } = renewingCredentials([grantFor(alice, 'second', 1_000_000 + 2 * hour)], [grantFor(alice, 'first', 1_000_000 + hour)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  const states: string[] = [];
  connection.subscribe(() => states.push(connection.getState().status));
  t.mock.timers.tick(hour - 6 * 60_000);
  await flush();
  assert.equal(connection.grant()?.accessToken, 'second');
  assert.equal(renewCalls[0].previousToken, 'first');
  assert.ok(!states.includes('reconnect'));
});

test('a failed early renewal falls back to reconnect at expiry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const { credentials } = renewingCredentials([], [grantFor(alice, 'first', 1_000_000 + hour)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  t.mock.timers.tick(hour - 6 * 60_000);
  await flush();
  assert.equal(connection.grant()?.accessToken, 'first');
  t.mock.timers.tick(5 * 60_000);
  await flush();
  assert.deepEqual(connection.getState(), { status: 'reconnect', account: alice });
});

test('a rejected token is renewed once before asking to reconnect', async () => {
  const { credentials, calls, renewCalls } = renewingCredentials([grantFor(alice, 'fresh')], [grantFor(alice, 'stale')]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  await connection.reportRejected('stale');
  assert.deepEqual(calls.rejected, ['stale']);
  assert.equal(renewCalls.length, 1);
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  assert.equal(connection.grant()?.accessToken, 'fresh');
  await connection.disconnect();
});

test('a renewal finishing after disconnect is ignored', async () => {
  let finish!: (grant: GoogleGrant) => void;
  const { credentials } = renewingCredentials([() => new Promise(resolve => { finish = resolve; })]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice) });
  const loading = connection.load();
  await flush();
  await connection.disconnect();
  finish({ accessToken: 'late', expiresAt: Date.now() + hour, account: alice });
  await loading;
  assert.deepEqual(connection.getState(), { status: 'disconnected' });
  assert.equal(connection.grant(), null);
});

test('overdue renewal and expiry timers firing together still renew silently', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const { credentials } = renewingCredentials([grantFor(alice, 'second', 1_000_000 + 3 * hour)], [grantFor(alice, 'first', 1_000_000 + hour)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  t.mock.timers.tick(hour);
  await flush();
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  assert.equal(connection.grant()?.accessToken, 'second');
  await connection.disconnect();
});

test('a remembered account that was offline at load renews once back online', async () => {
  let online = false;
  const { credentials } = renewingCredentials([grantFor(alice, 'later')]);
  const connection = createAccountConnection({ credentials, store: fakeStore(alice), isOnline: () => online });
  await connection.load();
  assert.equal(connection.getState().status, 'reconnect');
  online = true;
  await connection.renewIfNeeded();
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  await connection.disconnect();
});

test('renewing when already connected does nothing', async () => {
  const { credentials, renewCalls } = renewingCredentials([], [grantFor(alice)]);
  const connection = createAccountConnection({ credentials, store: fakeStore() });
  await connection.load();
  await connection.connect();
  await connection.renewIfNeeded();
  assert.equal(renewCalls.length, 0);
  await connection.disconnect();
});

const withFiles = (account: GoogleAccount, fileAccess: boolean, token = 'new-token') =>
  () => Promise.resolve({ accessToken: token, expiresAt: Date.now() + hour, account, fileAccess });

async function connectedWithoutFiles(...next: (() => Promise<GoogleGrant>)[]) {
  const store = fakeStore();
  const { credentials, calls } = fakeCredentials([withFiles(alice, false, 'old-token'), ...next]);
  const online = { value: true };
  const connection = createAccountConnection({ credentials, store, isOnline: () => online.value });
  await connection.load();
  await connection.connect();
  return { connection, store, calls, online };
}
const noFiles = { status: 'connected', account: alice, fileAccess: false };

test('allowing file access later keeps the account connected and uses the new access', async () => {
  const { connection } = await connectedWithoutFiles(withFiles(alice, true));
  assert.deepEqual(connection.getState(), noFiles);
  assert.deepEqual(await connection.allowFiles(), { allowed: true });
  assert.deepEqual(connection.getState(), { ...noFiles, fileAccess: true });
  assert.equal(connection.grant()?.accessToken, 'new-token');
  await connection.disconnect();
});

test('a cancelled, blocked, offline or different-account answer leaves the connection as it was', async () => {
  const fail = (reason: 'cancelled' | 'blocked') => () => Promise.reject(new GoogleSignInError(reason));
  const { connection, store, online } = await connectedWithoutFiles(fail('cancelled'), fail('blocked'), withFiles(bob, true));
  const messages: (string | null)[] = [];
  const ask = async () => {
    const answer = await connection.allowFiles();
    messages.push(answer.allowed ? 'allowed' : answer.message);
    assert.deepEqual(connection.getState(), noFiles);
    assert.equal(connection.grant()?.accessToken, 'old-token');
  };
  await ask();
  await ask();
  await ask();
  online.value = false;
  await ask();
  assert.match(messages[0]!, /cancelled/);
  assert.match(messages[1]!, /pop-ups/);
  assert.equal(messages[2], differentCopy);
  assert.equal(messages[3], offlineCopy);
  assert.deepEqual(store.current(), alice);
  await connection.disconnect();
});

test('leaving the box unticked again says so and stays connected', async () => {
  const { connection } = await connectedWithoutFiles(withFiles(alice, false));
  const answer = await connection.allowFiles();
  assert.ok(!answer.allowed && /tick/.test(answer.message!));
  assert.deepEqual(connection.getState(), noFiles);
  await connection.disconnect();
});

test('file access allowed after a disconnect is ignored', async () => {
  let finish!: (grant: GoogleGrant) => void;
  const { connection } = await connectedWithoutFiles(() => new Promise(resolve => { finish = resolve; }));
  const asking = connection.allowFiles();
  await connection.disconnect();
  finish(await withFiles(alice, true)());
  assert.deepEqual(await asking, { allowed: false, message: null });
  assert.deepEqual(connection.getState(), { status: 'disconnected' });
  assert.equal(connection.grant(), null);
});

test('Drive refusing files marks only the access it refused', async () => {
  const store = fakeStore();
  const connection = createAccountConnection({ credentials: fakeCredentials([grantFor(alice)]).credentials, store });
  await connection.load();
  await connection.connect();
  connection.reportNoFileAccess('an-older-token');
  assert.deepEqual(connection.getState(), { status: 'connected', account: alice });
  connection.reportNoFileAccess('alice-token');
  assert.deepEqual(connection.getState(), noFiles);
  assert.equal(connection.grant()?.fileAccess, false);
  await connection.disconnect();
});
