import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveAppDataScope, driveFileScope, GoogleSignInError, googleScopes, lazyCredentials, readGoogleAccount, probeFileAccess, renewalScopes, signInFailureReason, type GoogleCredentials } from '../../src/shared/sync/google/credentials';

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

const refusal = (code: string) => Object.assign(new Error('refused'), { code });

test('sign-in asks for file access as well as the hidden folder', () => {
  const scopes: readonly string[] = googleScopes;
  assert.ok(scopes.includes(driveFileScope));
  assert.ok(scopes.includes(driveAppDataScope));
});

test('renewal retries without file access when Google wants consent, and passes the token on', async () => {
  const asked: string[][] = [];
  const renewed = await renewalScopes(async scopes => {
    asked.push(scopes);
    if (scopes.includes(driveFileScope)) throw refusal('NEEDS_CONSENT');
    return { accessToken: 'without-files' };
  });
  assert.deepEqual(renewed, { accessToken: 'without-files', fileAccess: false });
  assert.equal((await renewalScopes(async () => ({ accessToken: 'all' }))).fileAccess, true);
  assert.equal(asked.length, 2);
  assert.ok(asked[1].includes(driveAppDataScope));
  await assert.rejects(renewalScopes(async () => { throw refusal('NEEDS_CONSENT'); }));
});

test('renewal passes other failures on without giving up file access', async () => {
  let attempts = 0;
  await assert.rejects(renewalScopes(async () => { attempts++; throw refusal('FAILED'); }));
  assert.equal(attempts, 1);
});

test('after an Android sign-in, only a clear answer settles whether file access was allowed', async () => {
  assert.equal(await probeFileAccess(async () => ({ accessToken: 't' })), true);
  assert.equal(await probeFileAccess(async () => { throw refusal('NEEDS_CONSENT'); }), false);
  assert.equal(await probeFileAccess(async () => { throw refusal('FAILED'); }), undefined);
});
