import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withContentLock } from '../../src/shared/features/files/transfers/contentLocks';

// Each tab loads the module for itself, so only a lock the browser holds is shared between them.
const otherTab = await import(`${'../../src/shared/features/files/transfers/contentLocks'}.ts?other-tab`) as { withContentLock: typeof withContentLock };

test('two tabs working on the same file take turns, and other files don’t wait', async () => {
  assert.notEqual(otherTab.withContentLock, withContentLock);
  const steps: string[] = [];
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const first = withContentLock('same', async () => { steps.push('first starts'); await held; steps.push('first ends'); });
  const second = otherTab.withContentLock('same', async () => { steps.push('second starts'); });
  await otherTab.withContentLock('another', async () => { steps.push('another file'); });
  release();
  await Promise.all([first, second]);
  assert.deepEqual(steps, ['first starts', 'another file', 'first ends', 'second starts']);
});

test('work that fails reports it and lets the next go on', async () => {
  await assert.rejects(withContentLock('failing', async () => { throw new Error('no space'); }), /no space/);
  assert.equal(await withContentLock('failing', async () => 'next'), 'next');
});
