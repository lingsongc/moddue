import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRenewingConnect } from '../../src/shared/features/files/transfers/renewingDrive';
import { DriveTransportError } from '../../src/shared/sync/drive/driveTransport';

const grantFor = (accessToken: string, sub = 'a') => ({ accessToken, expiresAt: 0, account: { sub, email: 'a@x.com' } });

function setup(renewed: ReturnType<typeof grantFor> | null) {
  const accepted = new Set(['new']);
  const state = { grant: grantFor('old') as ReturnType<typeof grantFor> | null, rejected: [] as string[], noFiles: [] as string[], sent: [] as string[], error: new DriveTransportError(401) };
  const connect = createRenewingConnect({
    grant: () => state.grant,
    async reportRejected(token) { state.rejected.push(token); state.grant = renewed; },
    reportNoFileAccess(token) { state.noFiles.push(token); },
    async open(grant) {
      return { accountSub: grant.account.sub, async piece(name: string) {
        state.sent.push(`${grant.accessToken}:${name}`);
        if (!accepted.has(grant.accessToken)) throw state.error;
        return name;
      } };
    },
  });
  return { state, connect: () => connect(new AbortController().signal) };
}

test('access refused partway is reported and renewed, and the same request carries on', async () => {
  const { state, connect } = setup(grantFor('new'));
  const drive = (await connect())!;
  assert.equal(drive.accountSub, 'a');
  assert.equal(await drive.piece('p1'), 'p1');
  assert.equal(await drive.piece('p2'), 'p2');
  assert.deepEqual(state.sent, ['old:p1', 'new:p1', 'new:p2']);
  assert.deepEqual(state.rejected, ['old']);
});

test('access that can’t be renewed, or comes back for another account, still fails as refused', async () => {
  const refused = (error: unknown) => error instanceof DriveTransportError && error.status === 401;
  for (const renewed of [null, grantFor('new', 'b')]) {
    const { state, connect } = setup(renewed);
    await assert.rejects((await connect())!.piece('p1'), refused);
    assert.deepEqual(state.sent, ['old:p1']);
    assert.deepEqual(state.rejected, ['old']);
  }
});

test('other failures aren’t retried, and there is nothing to connect without access', async () => {
  const { state, connect } = setup(grantFor('new'));
  state.error = new DriveTransportError(503);
  await assert.rejects((await connect())!.piece('p1'));
  assert.deepEqual([state.sent, state.rejected], [['old:p1'], []]);
  state.grant = null;
  assert.equal(await connect(), null);
});

test('Drive refusing files tells the account which access it refused, and isn’t retried', async () => {
  const { state, connect } = setup(grantFor('new'));
  state.error = new DriveTransportError(403, 'insufficientScopes');
  await assert.rejects((await connect())!.piece('p1'));
  assert.deepEqual([state.sent, state.noFiles, state.rejected], [['old:p1'], ['old'], []]);
});
