import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { openCommentDraft } from '../../src/shared/features/pdf/commentDraft';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { CommentFields, CommentText } = await import('../../src/shared/features/pdf/components/CommentEditor');
hook.deregister();

function setup(text = '') {
  const did: string[] = [];
  let failing = false;
  const draft = openCommentDraft(text, {
    async save(saved) { if (failing) throw new Error('full'); did.push(saved); },
    async remove() { did.push('(removed)'); },
  });
  return { draft, did, fail: (on: boolean) => { failing = on; } };
}

test('a comment is saved once typing pauses, not at each key', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { draft, did } = setup();
  for (const text of ['A', 'As', 'Ask']) { draft.change(text); t.mock.timers.tick(500); }
  assert.deepEqual([did, draft.isUnsaved()], [[], true]);
  t.mock.timers.tick(500);
  assert.deepEqual([did, draft.isUnsaved()], [['Ask'], false]);
});

test('closing the editor or hiding the app saves at once, and only what changed', async () => {
  const { draft, did } = setup('Old');
  await draft.flush();
  draft.change('New');
  await draft.flush();
  draft.change('Newer');
  await draft.close();
  assert.deepEqual(did, ['New', 'Newer']);
});

test('a comment left empty is removed when its editor closes, and not before', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { draft, did } = setup('Old');
  draft.change('  ');
  t.mock.timers.tick(5000);
  await draft.flush();
  assert.deepEqual(did, []);
  await draft.close();
  assert.deepEqual(did, ['(removed)']);
});

test('text that couldn’t be handed over is still unsaved and goes with the next save', async () => {
  const { draft, did, fail } = setup();
  draft.change('Keep me');
  fail(true);
  await assert.rejects(draft.flush());
  assert.equal(draft.isUnsaved(), true);
  fail(false);
  await draft.close();
  assert.deepEqual(did, ['Keep me']);
});

test('if the comment is deleted elsewhere, its text stays to be copied and is not saved again', async () => {
  const { draft, did } = setup('Old');
  draft.change('My words');
  draft.setDeleted();
  const html = renderToStaticMarkup(createElement(CommentFields, { draft, onClose: () => {}, onDelete: () => {} }));
  assert.match(html, /This comment was deleted/);
  assert.match(html, /<textarea[^>]*readOnly[^>]*>My words<|<textarea[^>]*readonly[^>]*>My words</i);
  assert.match(html, /Copy text/);
  await draft.close();
  assert.deepEqual(did, []);
});

test('the comment field is named and stops at 10,000 characters', () => {
  const html = renderToStaticMarkup(createElement(CommentFields, { draft: setup('Hi').draft, onClose: () => {}, onDelete: () => {} }));
  assert.match(html, /<label[^>]*>Comment/);
  assert.match(html, /maxLength="10000"/i);
});

test('Comment is shown once, as the field’s label unless a title already says it, and always read out', () => {
  const fields = (isTitled: boolean) => renderToStaticMarkup(createElement(CommentFields, { isTitled, draft: setup().draft, onClose() {}, onDelete() {} }));
  assert.match(fields(false), /<label[^>]*>Comment<\/label>/);
  assert.doesNotMatch(fields(true), /<label/);
  assert.match(fields(true), /<textarea[^>]*aria-label="Comment"/);
});

test('the note on a mark is called a note, says who wrote it, and only the note can be deleted here', () => {
  const html = renderToStaticMarkup(createElement(CommentFields, { title: 'Note', author: 'Tutor', draft: setup('Hi').draft, onClose() {}, onDelete() {} }));
  assert.match(html, /<label[^>]*>Note<\/label>/);
  assert.match(html, /By Tutor/);
  assert.match(html, /Delete note/);
});

test('a comment that came with the PDF can be read but not changed or deleted', () => {
  const html = renderToStaticMarkup(createElement(CommentText, { text: 'See page 4', onClose() {} }));
  assert.match(html, /<textarea[^>]*readonly[^>]*>See page 4</i);
  assert.match(html, /came with the PDF/);
  assert.deepEqual([...html.matchAll(/<button[^>]*>(?:<[^>]*>)*([^<]+)/g)].map(([, name]) => name), ['Close']);
});
