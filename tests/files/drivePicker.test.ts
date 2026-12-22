import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWebDrivePicker, DrivePickerError, openPickSession } from '../../src/shared/features/files/drivePicker';

const grant = { accessToken: 'secret-token', expiresAt: Date.now() + 60_000, account: { sub: 's1', email: 'a@x.com' } };
const session = (nonce: string, more: Partial<Parameters<typeof openPickSession>[1]> = {}) =>
  openPickSession(nonce, { onToken() {}, onReceived() {}, onNoReply() {}, ...more });
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

function setup() {
  const opened: string[] = [];
  const picker = createWebDrivePicker({ openWindow: url => { opened.push(url); return {}; }, baseUrl: 'http://localhost/notes/general' });
  return { opened, picker, nonce: () => new URL(opened[0]).hash.slice(1) };
}

test('the window opens at once, carrying neither the token nor the account', () => {
  const { opened, picker, nonce } = setup();
  const picking = picker.pick(grant);
  assert.equal(opened.length, 1);
  assert.equal(new URL(opened[0]).pathname, '/pick.html');
  assert.doesNotMatch(opened[0], /secret-token|a@x\.com/);
  session(nonce()).finish({ type: 'cancelled' });
  return picking;
});

test('the token goes only to a window that says it is ready, and the picked files come back', async () => {
  const { picker, nonce } = setup();
  const picking = picker.pick(grant);
  const tokens: string[] = [];
  const helper = session(nonce(), { onToken: token => tokens.push(token) });
  await settle();
  assert.deepEqual(tokens, []);
  helper.ready();
  await settle();
  assert.deepEqual(tokens, ['secret-token']);
  helper.finish({ type: 'picked', ids: ['f1', 'f2'] });
  assert.deepEqual(await picking, ['f1', 'f2']);
});

test('closing the window picks nothing, and a malformed message is ignored', async () => {
  const { picker, nonce } = setup();
  const picking = picker.pick(grant);
  const channel = new BroadcastChannel(`moddue-pick:${nonce()}`);
  channel.postMessage({ type: 'picked', ids: 'f1' });
  channel.close();
  await settle();
  session(nonce()).finish({ type: 'cancelled' });
  assert.deepEqual(await picking, []);
});

test('a blocked window and a picker that couldn’t load are told apart', async () => {
  const reason = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error instanceof DrivePickerError ? error.reason : error);
  assert.equal(await reason(createWebDrivePicker({ openWindow: () => null, baseUrl: 'http://localhost' }).pick(grant)), 'blocked');
  const { picker, nonce } = setup();
  const picking = reason(picker.pick(grant));
  session(nonce()).finish({ type: 'failed' });
  assert.equal(await picking, 'failed');
});

test('a window opened without a session from Moddue is refused', () => {
  assert.throws(() => session('nonsense'));
});

test('the window hears that its files arrived, and says when Moddue no longer answers', async () => {
  const { picker, nonce } = setup();
  const heard: string[] = [];
  const options = { onReceived: () => heard.push('received'), onNoReply: () => heard.push('no reply'), replyMs: 30 };
  const picking = picker.pick(grant);
  session(nonce(), options).finish({ type: 'picked', ids: ['f1'] });
  assert.deepEqual(await picking, ['f1']);
  await settle();
  assert.deepEqual(heard, ['received']);
  // Moddue has its answer and stopped listening, as after a reload of this window or closing Moddue's own.
  const late = session(nonce(), options);
  late.ready();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.deepEqual(heard, ['received', 'no reply']);
  late.close();
});

test('cancelling in Moddue stops listening to the window', async () => {
  const { picker, nonce } = setup();
  const cancel = new AbortController();
  const picking = picker.pick(grant, cancel.signal);
  cancel.abort();
  assert.deepEqual(await picking, []);
  const heard: string[] = [];
  session(nonce(), { onNoReply: () => heard.push('no reply'), replyMs: 20 }).finish({ type: 'picked', ids: ['f1'] });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(heard, ['no reply']);
});
