import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccountConnection } from '../../src/sync/google/accountConnection';
import type { ConnectedAccountStore } from '../../src/sync/google/connectedAccountStore';
import { GoogleSignInError, type GoogleAccount, type GoogleCredentials, type GoogleGrant } from '../../src/sync/google/credentials';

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
  await connection.reportRejected();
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

test('a failed disconnect keeps the account and reports it', async () => {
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
