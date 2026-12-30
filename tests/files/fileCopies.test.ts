import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createFileCopies, type CopyForm } from '../../src/shared/features/files/fileCopies';
import type { SaveCopyResult } from '../../src/shared/features/files/saveFileCopy';

const file = (id: string, annotated = false) => ({ attachment: { id, filename: `${id}.pdf`, byteSize: 10 }, annotated }) as ListedFile;

function setup({ now = [] as ListedFile[], answers = {} as Record<string, SaveCopyResult['outcome'][]> } = {}) {
  const saved: string[] = [], problems: (string | null)[] = [];
  const copies = createFileCopies({
    async list(ids) { return now.filter(({ attachment }) => ids.includes(attachment.id)); },
    async save({ attachment: { id } }, { form, confirmed }) {
      const outcome = answers[id]?.shift() ?? 'saved';
      if (outcome === 'saved') saved.push(`${id} ${form}${confirmed ? ' agreed' : ''}`);
      return { outcome } as SaveCopyResult;
    },
    onProblem: problem => problems.push(problem),
  });
  return { copies, saved, problems, step: () => copies.state()?.kind ?? null };
}
const forms: CopyForm[] = ['drawn', 'editable'];

test('files without annotations are saved as they are, without a question', async () => {
  const { copies, saved, step } = setup();
  await copies.start([file('a'), file('b')]);
  assert.deepEqual([saved, step()], [['a original', 'b original'], null]);
});

test('an annotated file asks which copy, and saves the one chosen', async () => {
  for (const form of forms) {
    const { copies, saved, step } = setup();
    await copies.start([file('a', true)]);
    assert.deepEqual([saved, step()], [[], 'form']);
    await copies.choose(form);
    assert.deepEqual([saved, step()], [[`a ${form}`], null]);
  }
});

test('several files ask once, and only the annotated ones follow the answer', async () => {
  const { copies, saved, step } = setup();
  await copies.start([file('a'), file('b', true), file('c', true)]);
  assert.equal(step(), 'form');
  await copies.choose('drawn');
  assert.deepEqual([saved, step()], [['a original', 'b drawn', 'c drawn'], null]);
});

test('Download original never asks', async () => {
  const { copies, saved } = setup();
  await copies.start([file('a', true)], { original: true });
  assert.deepEqual(saved, ['a original']);
});

test('annotations made since the file was listed count', async () => {
  const { copies, step } = setup({ now: [file('a', true)] });
  await copies.start([file('a')]);
  assert.equal(step(), 'form');
});

test('the chosen copy carries on after the mobile-data question', async () => {
  const { copies, saved, step } = setup({ answers: { b: ['confirm'] } });
  await copies.start([file('a', true), file('b', true)]);
  await copies.choose('editable');
  assert.deepEqual([saved, step()], [['a editable'], 'confirm']);
  await copies.agree();
  assert.deepEqual([saved, step()], [['a editable', 'b editable agreed'], null]);
});

test('a copy that can’t be made is said so, with the original instead or the next file', async () => {
  for (const [take, expected] of [[true, ['a original', 'b drawn']], [false, ['b drawn']]] as const) {
    const { copies, saved, step } = setup({ answers: { a: ['copy-failed'] } });
    await copies.start([file('a', true), file('b', true)]);
    await copies.choose('drawn');
    assert.deepEqual([saved, step()], [[], 'failed']);
    await (take ? copies.takeOriginal() : copies.skip());
    assert.deepEqual([saved, step()], [expected, null]);
  }
});

test('cancelling a question saves nothing more', async () => {
  const { copies, saved, step } = setup();
  await copies.start([file('a', true)]);
  copies.cancel();
  await copies.choose('drawn');
  assert.deepEqual([saved, step()], [[], null]);
});

test('the files after one take their own form when the original also has to ask', async () => {
  const { copies, saved, step } = setup({ answers: { a: ['copy-failed', 'confirm'] } });
  await copies.start([file('a', true), file('b', true)]);
  await copies.choose('editable');
  await copies.takeOriginal();
  assert.equal(step(), 'confirm');
  await copies.agree();
  assert.deepEqual([saved, step()], [['a original agreed', 'b editable agreed'], null]);
});

test('cancelling while a copy is being made hands nothing over', async () => {
  let release = () => {}, handed = 0;
  const copies = createFileCopies({ list: async () => [], onProblem() {}, async save(_, { signal }) {
    await new Promise<void>(resolve => { release = resolve; });
    if (signal.aborted) return { outcome: 'cancelled' };
    handed++;
    return { outcome: 'saved' };
  } });
  await copies.start([file('a', true), file('b', true)]);
  const made = copies.choose('drawn');
  copies.cancel();
  release();
  await made;
  assert.deepEqual([handed, copies.state()], [0, null]);
});

test('a second download leaves the first one going, and their questions take turns', async () => {
  const saved: string[] = [];
  let release = (_: SaveCopyResult) => {};
  const copies = createFileCopies({ list: async () => [], onProblem() {}, async save({ attachment: { id } }, { form, confirmed, signal }) {
    if (id === 'slow' && !confirmed) {
      const result = await new Promise<SaveCopyResult>(resolve => { release = resolve; });
      if (signal.aborted) return { outcome: 'cancelled' };
      if (result.outcome !== 'saved') return result;
    }
    saved.push(`${id} ${form}`);
    return { outcome: 'saved' };
  } });
  const asked = () => { const step = copies.state(); return step && [step.kind, (step.kind === 'form' ? step.files[0] : step.copies[0].file).attachment.id]; };

  const first = copies.start([file('slow')]);
  await new Promise(setImmediate);
  await copies.start([file('b')]);
  release({ outcome: 'saved' });
  await first;
  assert.deepEqual(saved, ['b original', 'slow original']);

  const second = copies.start([file('slow')]);
  await new Promise(setImmediate);
  await copies.start([file('c', true)]);
  release({ outcome: 'confirm', size: 1 });
  await second;
  assert.deepEqual(asked(), ['form', 'c']);
  await copies.choose('drawn');
  assert.deepEqual(asked(), ['confirm', 'slow']);
  await copies.agree();
  assert.deepEqual([saved.slice(2), asked()], [['c drawn', 'slow original'], null]);
});

test('any other problem stops and is reported', async () => {
  const { copies, saved, problems } = setup({ answers: { a: ['offline'] } });
  await copies.start([file('a'), file('b')]);
  assert.deepEqual(saved, []);
  assert.match(problems.at(-1)!, /offline/i);
});
