import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openAnnotationSession } from '../../src/shared/features/pdf/annotationSession';
import type { AnnotationChange } from '../../src/shared/features/pdf/data-access/annotationRepository';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import type { AnnotationView } from '../../src/shared/features/pdf/engine/annotationView';
import { RecordDeletedError } from '../../src/shared/sync/liveRecords';
import { samples } from '../helpers/annotations';

const { comment, highlight, textBox } = samples;
const at = (x: number): AnnotationRecord['geometry'] => ({ box: { x, y: 20, width: 200, height: 40 } });
const settle = () => new Promise(resolve => setTimeout(resolve));

/** Stored annotations that behave like the repository, and a page whose user and other devices the test plays. */
async function setup(...initial: AnnotationRecord[]) {
  const stored = new Map(initial.map(record => [record.id, record]));
  const binned = new Map<string, AnnotationRecord>();
  const page = new Map<string, AnnotationRecord>();
  const busy = new Set<string>();
  const saves: { changes: readonly AnnotationChange[]; requestId: string }[] = [];
  const done = new Set<string>();
  const failures: (Error | 'lost answer')[] = [];
  const db = { pdfDeleted: false, announced: 0, readFails: false, hold: null as Promise<void> | null };
  let changed: Parameters<AnnotationView['onChange']>[0] = () => {}, idle = () => {}, heard = () => {}, editable = true;

  const apply = (changes: readonly AnnotationChange[]) => {
    for (const change of changes) {
      if (change.kind === 'create') stored.set(change.record.id, change.record);
      else if (change.kind === 'restore') { const record = binned.get(change.id); if (record) { stored.set(change.id, record); binned.delete(change.id); } }
      else {
        const record = stored.get(change.id);
        if (!record) continue;
        if (change.kind === 'patch') stored.set(change.id, { ...record, ...change.fields });
        else { binned.set(change.id, record); stored.delete(change.id); }
      }
    }
  };
  const session = openAnnotationSession({
    onChange: listener => { changed = listener; return () => { changed = () => {}; }; },
    onIdle: listener => { idle = listener; return () => { idle = () => {}; }; },
    busy: () => busy,
    allowEditing: allowed => { editable = allowed; },
    async show({ put, remove }) { put.forEach(record => page.set(record.id, record)); remove.forEach(id => page.delete(id)); },
  }, {
    async read() { if (db.readFails) throw new Error('read'); return { records: [...stored.values()], isPdfDeleted: db.pdfDeleted }; },
    async save(changes, requestId) {
      saves.push({ changes, requestId });
      await db.hold;
      if (db.pdfDeleted) throw new RecordDeletedError();
      const failure = failures.shift();
      if (failure && failure !== 'lost answer') throw failure;
      if (!done.has(requestId)) { done.add(requestId); apply(changes); }
      if (failure) throw new Error(failure);
      heard();
    },
    subscribe: listener => { heard = listener; return () => { heard = () => {}; }; },
    announce: () => { db.announced += 1; },
  });
  await settle();
  return {
    session, stored, page, saves, failures, db, busy, isEditable: () => editable,
    /** The user finishes one action. */
    act: (...changes: (AnnotationRecord | string)[]) => changed(changes.map(change => {
      if (typeof change === 'string') { page.delete(change); return { id: change, annotation: null }; }
      page.set(change.id, change);
      return { id: change.id, annotation: change };
    })),
    async arrive(change: () => void) { change(); heard(); await settle(); },
    async release() { busy.clear(); idle(); await settle(); },
    kinds: () => saves.map(save => save.changes.map(change => change.kind)),
  };
}

test('opening and closing a PDF untouched shows its annotations and writes nothing', async () => {
  const { session, page, saves, db } = await setup(comment, highlight);
  assert.deepEqual([...page.values()], [comment, highlight]);
  await session.close();
  assert.deepEqual([saves, db.announced], [[], 0]);
});

test('a change that arrives and is reported back writes nothing', async () => {
  const { arrive, act, stored, page, saves } = await setup(comment);
  const theirs = { ...comment, text: 'Theirs' };
  await arrive(() => stored.set('comment', theirs));
  assert.deepEqual(page.get('comment'), theirs);
  act(theirs);
  await settle();
  assert.deepEqual(saves, []);
});

test('an action saves only what changed, all together', async () => {
  const { act, saves, stored, session, db } = await setup(comment, highlight);
  act({ ...comment, text: 'Changed' }, textBox, 'highlight');
  await session.close();
  assert.deepEqual(saves.map(save => save.changes), [[{ kind: 'patch', id: 'comment', fields: { text: 'Changed' } }, { kind: 'create', record: textBox }, { kind: 'delete', id: 'highlight' }]]);
  assert.deepEqual([[...stored.keys()], db.announced], [['comment', 'textBox'], 1]);
});

test('undoing a delete restores the same annotation', async () => {
  const { act, stored, kinds } = await setup(comment);
  act('comment');
  await settle();
  act({ ...comment, color: '#112233' });
  await settle();
  assert.deepEqual([kinds(), [...stored.values()]], [[['delete'], ['restore', 'patch']], [{ ...comment, color: '#112233' }]]);
});

test('an annotation deleted elsewhere leaves the page, and undoing an edit to it doesn’t bring it back', async () => {
  const { act, arrive, stored, page, saves } = await setup(comment, highlight);
  await arrive(() => stored.delete('comment'));
  assert.deepEqual([...page.keys()], ['highlight']);
  act({ ...comment, text: 'Before' });
  await settle();
  assert.deepEqual([[...page.keys()], saves], [['highlight'], []]);
});

test('an edit to an annotation already deleted elsewhere is left out, and it leaves the page', async () => {
  const { act, stored, page } = await setup(comment, highlight);
  stored.delete('comment');
  act({ ...comment, text: 'Late' });
  await settle();
  assert.deepEqual([[...page.keys()], [...stored.keys()]], [['highlight'], ['highlight']]);
});

test('a move from another device during a local move ends with one position everywhere', async () => {
  const { act, arrive, release, busy, stored, page } = await setup(textBox);
  busy.add('textBox');
  await arrive(() => stored.set('textBox', { ...textBox, geometry: at(300) }));
  assert.deepEqual(page.get('textBox'), textBox);
  act({ ...textBox, geometry: at(50) });
  await release();
  assert.deepEqual([stored.get('textBox')?.geometry, page.get('textBox')?.geometry], [at(50), at(50)]);
});

test('a colour from another device during a local move is kept with it', async () => {
  const { act, arrive, release, busy, stored, page } = await setup(textBox);
  busy.add('textBox');
  await arrive(() => stored.set('textBox', { ...textBox, color: '#112233' }));
  act({ ...textBox, geometry: at(50) });
  await release();
  const both = { ...textBox, color: '#112233', geometry: at(50) };
  assert.deepEqual([stored.get('textBox'), page.get('textBox')], [both, both]);
});

test('a waiting change shows when the person lets go without changing anything', async () => {
  const { arrive, release, busy, stored, page, saves } = await setup(comment);
  busy.add('comment');
  await arrive(() => stored.set('comment', { ...comment, text: 'Theirs' }));
  assert.equal(page.get('comment')?.text, comment.text);
  await release();
  assert.deepEqual([page.get('comment')?.text, saves], ['Theirs', []]);
});

test('a failed save keeps the annotation on the page, lets others save, and saves once when retried', async () => {
  const { session, act, failures, stored, page, saves } = await setup(highlight);
  failures.push(new Error('full'));
  act(comment);
  act({ ...comment, text: 'Later' });
  act({ ...highlight, color: '#112233' });
  await settle();
  assert.deepEqual([session.state().problem, session.state().unsaved, page.get('comment')?.text], ['save', true, 'Later']);
  assert.deepEqual([stored.has('comment'), stored.get('highlight')?.color], [false, '#112233']);
  session.retry();
  await settle();
  assert.deepEqual([session.state().problem, session.state().unsaved, stored.get('comment')?.text], [null, false, 'Later']);
  assert.equal(saves[0].requestId, saves[2].requestId);
});

test('retrying a save that did land doesn’t save it twice', async () => {
  const { session, act, failures, stored, arrive } = await setup(comment);
  failures.push('lost answer');
  act({ ...comment, text: 'Mine' });
  await settle();
  await arrive(() => stored.set('comment', { ...comment, text: 'Newer' }));
  session.retry();
  await settle();
  assert.equal(stored.get('comment')?.text, 'Newer');
});

test('deleting the PDF stops editing, and restoring it saves what was waiting', async () => {
  const { session, act, arrive, db, stored, isEditable } = await setup();
  db.pdfDeleted = true;
  act(comment);
  await settle();
  assert.deepEqual([session.state(), isEditable()], [{ problem: null, unsaved: true, isPdfDeleted: true }, false]);
  await arrive(() => { db.pdfDeleted = false; });
  assert.deepEqual([session.state(), isEditable(), stored.has('comment')], [{ problem: null, unsaved: false, isPdfDeleted: false }, true, true]);
});

test('annotations that couldn’t be read show after trying again', async () => {
  const { session, arrive, db, stored, page } = await setup();
  await arrive(() => { db.readFails = true; stored.set('comment', comment); });
  assert.equal(session.state().problem, 'read');
  db.readFails = false;
  session.retry();
  await settle();
  assert.deepEqual([session.state().problem, page.has('comment')], [null, true]);
});

test('settled waits for a save under way, and closing still finishes what is waiting', async () => {
  const { session, act, db, stored } = await setup();
  let finish = () => {};
  db.hold = new Promise(resolve => { finish = resolve; });
  act(comment);
  let isSettled = false;
  void session.settled().then(() => { isSettled = true; });
  await settle();
  assert.deepEqual([isSettled, session.state().unsaved], [false, true]);
  act(highlight);
  const closed = session.close();
  finish();
  await closed;
  assert.deepEqual([isSettled, [...stored.keys()], db.announced], [true, ['comment', 'highlight'], 1]);
});

test('typing in a text box is saved after a pause, not at each key', async t => {
  const { act, busy, saves, session, stored } = await setup(textBox);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  busy.add('textBox');
  for (const text of ['A', 'An', 'Ans']) { act({ ...textBox, text }); t.mock.timers.tick(400); }
  assert.deepEqual([saves, session.state().unsaved], [[], true]);
  t.mock.timers.tick(600);
  t.mock.timers.reset();
  await settle();
  assert.deepEqual([saves.map(save => save.changes), stored.get('textBox')?.text], [[[{ kind: 'patch', id: 'textBox', fields: { text: 'Ans' } }]], 'Ans']);
});

for (const end of ['the box is left', 'the app is hidden', 'the PDF closes'] as const) {
  test(`typed text is saved at once when ${end}`, async () => {
    const { act, busy, release, session, stored } = await setup(textBox);
    busy.add('textBox');
    act({ ...textBox, text: 'Last words' });
    if (end === 'the box is left') await release();
    else if (end === 'the app is hidden') session.flush();
    else await session.close();
    await settle();
    assert.equal(stored.get('textBox')?.text, 'Last words');
  });
}

test('moving a text box straight after typing saves both once', async () => {
  const { act, busy, saves } = await setup(textBox);
  busy.add('textBox');
  act({ ...textBox, text: 'New' });
  act({ ...textBox, text: 'New', geometry: at(50) });
  await settle();
  assert.deepEqual(saves.map(save => save.changes), [[{ kind: 'patch', id: 'textBox', fields: { geometry: at(50), text: 'New' } }]]);
});

for (const kind of ['comment', 'textBox'] as const) {
  test(`a new ${kind} is saved only once it has text`, async () => {
    const { act, session, saves, stored } = await setup();
    const blank = { ...samples[kind], text: '' };
    act(blank);
    await settle();
    assert.deepEqual([saves, session.records(), session.state().unsaved], [[], [], false]);
    act({ ...blank, text: 'Now' });
    await session.settled();
    assert.deepEqual([...stored.values()], [{ ...blank, text: 'Now' }]);
    act(kind);
    await settle();
    assert.equal(stored.size, 0);
  });
}

test('an empty new comment that is removed again writes nothing', async () => {
  const { act, saves } = await setup();
  act({ ...comment, text: '' });
  act('comment');
  await settle();
  assert.deepEqual(saves, []);
});

test('a text box left empty is deleted, but not while it is still being typed in', async () => {
  const { act, busy, release, stored, saves } = await setup(textBox);
  busy.add('textBox');
  act({ ...textBox, text: '' });
  await settle();
  assert.deepEqual(saves, []);
  await release();
  assert.equal(stored.has('textBox'), false);
});

test('while a comment is open for editing its deletion arrives, but changes to it wait', async () => {
  const { session, arrive, stored, page } = await setup(comment);
  session.setEditing('comment');
  await arrive(() => stored.set('comment', { ...comment, text: 'Theirs' }));
  assert.equal(page.get('comment')?.text, comment.text);
  session.setEditing(null);
  await settle();
  assert.equal(page.get('comment')?.text, 'Theirs');
  session.setEditing('comment');
  await arrive(() => stored.delete('comment'));
  assert.deepEqual([page.has('comment'), session.records()], [false, []]);
});

test('the list of annotations follows changes made here and elsewhere', async () => {
  const { session, act, arrive, stored } = await setup(comment);
  let heard = 0;
  session.subscribe(() => { heard += 1; });
  act(highlight);
  assert.deepEqual([session.records().map(({ id }) => id), heard], [['comment', 'highlight'], 1]);
  await settle();
  await arrive(() => stored.delete('comment'));
  assert.deepEqual(session.records().map(({ id }) => id), ['highlight']);
});
