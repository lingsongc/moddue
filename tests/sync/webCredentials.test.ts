import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveAppDataScope, driveFileScope, GoogleSignInError } from '../../src/shared/sync/google/credentials';
import { createWebCredentials, helperChannelName, parseHelperMessage } from '../../src/shared/sync/google/webCredentials';

const scope = `openid email ${driveAppDataScope}`;
const verified = (async () => new Response(JSON.stringify({ sub: 's1', email: 'a@x.com', email_verified: true }))) as typeof fetch;

function opener() {
  const opened: string[] = [];
  return { opened, openWindow: (url: string) => { opened.push(url); } };
}

function post(url: string, message: unknown) {
  const channel = new BroadcastChannel(helperChannelName(new URL(url).hash.slice(1)));
  channel.postMessage(message);
  channel.close();
}

async function failureReason(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof GoogleSignInError);
    return error.reason;
  }
  assert.fail('expected a sign-in failure');
}

test('parseHelperMessage treats a grant without the Drive scope as cancelled', () => {
  assert.deepEqual(parseHelperMessage({ type: 'grant', accessToken: 't', expiresAt: 2_000, scope: 'openid email' }, 1_000), { type: 'error', reason: 'cancelled' });
  assert.equal(parseHelperMessage({ type: 'grant', accessToken: 't', expiresAt: 2_000, scope }, 1_000)?.type, 'grant');
});

test('parseHelperMessage treats an expired grant as cancelled and ignores malformed messages', () => {
  assert.deepEqual(parseHelperMessage({ type: 'grant', accessToken: 't', expiresAt: 1_000, scope }, 1_000), { type: 'error', reason: 'cancelled' });
  assert.equal(parseHelperMessage({ type: 'grant', token: 't' }, 1_000), null);
});

test('signIn ends at once when the browser blocks the helper window', async () => {
  const signIn = createWebCredentials({ openWindow: () => null, send: verified, baseUrl: 'http://localhost' }).signIn();
  assert.equal(await failureReason(signIn), 'blocked');
});

test('signIn ends at once when the grant lacks Drive access', async () => {
  const { opened, openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost' }).signIn();
  post(opened[0], { type: 'grant', accessToken: 'tok', expiresAt: Date.now() + 60_000, scope: 'openid email' });
  assert.equal(await failureReason(signIn), 'cancelled');
});

test('signIn resolves with the account after a grant message', async () => {
  const { opened, openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost' }).signIn();
  const expiresAt = Date.now() + 3_600_000;
  post(opened[0], { type: 'grant', accessToken: 'tok', expiresAt, scope });
  assert.deepEqual(await signIn, { accessToken: 'tok', expiresAt, account: { sub: 's1', email: 'a@x.com' }, fileAccess: false });
});

test('signIn ignores messages on another nonce and times out as cancelled', async () => {
  const { openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost', timeoutMs: 50 }).signIn();
  post(`http://localhost/connect.html#${crypto.randomUUID()}`, { type: 'grant', accessToken: 'tok', expiresAt: Date.now() + 60_000, scope });
  assert.equal(await failureReason(signIn), 'cancelled');
});

test("signIn rejects with the helper's error reason", async () => {
  const { opened, openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost' }).signIn();
  post(opened[0], { type: 'error', reason: 'offline' });
  assert.equal(await failureReason(signIn), 'offline');
});

test('the opened helper URL is at the app root from any page and carries only the nonce', async () => {
  const { opened, openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost/calendar/week' }).signIn();
  const url = new URL(opened[0]);
  assert.equal(url.pathname, '/connect.html');
  assert.equal(url.search, '');
  assert.match(url.hash, /^#[0-9a-f-]{36}$/);
  post(opened[0], { type: 'error', reason: 'cancelled' });
  await failureReason(signIn);
});

test('sign-in succeeds without file access but not without the hidden folder', () => {
  const grant = { type: 'grant', accessToken: 't', expiresAt: 2_000 };
  assert.equal(parseHelperMessage({ ...grant, scope }, 1_000)?.type, 'grant');
  assert.equal(parseHelperMessage({ ...grant, scope: `openid email ${driveFileScope}` }, 1_000)?.type, 'error');
});

test('signIn says when file access was allowed', async () => {
  const { opened, openWindow } = opener();
  const signIn = createWebCredentials({ openWindow, send: verified, baseUrl: 'http://localhost' }).signIn();
  post(opened[0], { type: 'grant', accessToken: 'tok', expiresAt: Date.now() + 60_000, scope: `${scope} ${driveFileScope}` });
  assert.equal((await signIn).fileAccess, true);
});
