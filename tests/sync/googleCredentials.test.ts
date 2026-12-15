import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GoogleSignInError, lazyCredentials, readGoogleAccount, signInFailureReason, type GoogleCredentials } from '../../src/shared/sync/google/credentials';

function fakeFetch(respond: () => Response, seen: { auth?: string } = {}): typeof fetch {
  return (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.auth = new Headers(init?.headers).get('Authorization') ?? undefined;
    return respond();
  }) as typeof fetch;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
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

test('readGoogleAccount returns sub and email for a verified account', async () => {
  const seen: { auth?: string } = {};
  const account = await readGoogleAccount('tok', fakeFetch(() => json({ sub: 's1', email: 'a@x.com', email_verified: true }), seen));
  assert.deepEqual(account, { sub: 's1', email: 'a@x.com' });
  assert.equal(seen.auth, 'Bearer tok');
});

test('readGoogleAccount rejects an unverified email', async () => {
  assert.equal(await failureReason(readGoogleAccount('tok', fakeFetch(() => json({ sub: 's1', email: 'a@x.com', email_verified: false })))), 'failed');
});

test('readGoogleAccount reports offline when fetch throws', async () => {
  const send = (async () => { throw new TypeError('network'); }) as typeof fetch;
  assert.equal(await failureReason(readGoogleAccount('tok', send)), 'offline');
});

test('readGoogleAccount rejects a 401', async () => {
  assert.equal(await failureReason(readGoogleAccount('tok', fakeFetch(() => json({ error: 'invalid_token' }, 401)))), 'failed');
});

test('signInFailureReason separates cancel, offline and other failures', () => {
  assert.equal(signInFailureReason(new Error('The user canceled the sign-in flow.'), true), 'cancelled');
  assert.equal(signInFailureReason(new Error('16: Cancelled by user.'), true), 'cancelled');
  assert.equal(signInFailureReason(new Error('Network error'), false), 'offline');
  assert.equal(signInFailureReason(new Error('Developer console is not set up correctly.'), true), 'failed');
  assert.equal(signInFailureReason(new GoogleSignInError('offline'), true), 'offline');
});

test('lazily loaded credentials still offer silent renewal', async () => {
  const account = { sub: 'sub-1', email: 'a@x.com' };
  const renewed = { accessToken: 'new', expiresAt: 1, account };
  let loads = 0;
  const credentials = lazyCredentials(async (): Promise<GoogleCredentials> => {
    loads += 1;
    return {
      signIn: async () => renewed, signOut: async () => {}, rejectGrant: async () => {},
      renewSilently: async (known, previous) => ({ ...renewed, accessToken: `${known.sub}:${previous}` }),
    };
  });
  assert.equal(loads, 0);
  assert.ok(credentials.renewSilently);
  assert.equal((await credentials.renewSilently(account, 'old')).accessToken, 'sub-1:old');
  await credentials.signOut();
  assert.equal(loads, 1);
});
