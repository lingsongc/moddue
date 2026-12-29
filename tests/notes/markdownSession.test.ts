import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import type { JSONContent } from '@tiptap/core';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { readBlocks, startBlockSession } from '../../src/shared/features/notes/editor/blockMerge';
import { startMarkdownSession } from '../../src/shared/features/notes/editor/markdownSession';
import { createNoteMarkdown } from '../../src/shared/features/notes/editor/noteMarkdown';
import { undoHistory } from '../../src/shared/features/notes/editor/noteUndo';
import type { NoteSession } from '../../src/shared/features/notes/editor/noteSession';
import { noteFragment, readNoteText } from '../../src/shared/sync/notes/noteText';
import { versionDoc } from '../../src/shared/features/notes/editor/restoreVersion';
import { lines, noteDevice, shown, write } from '../helpers/openNotes';

const markdown = createNoteMarkdown();
const blocks = ({ doc }: NoteSession) => doc.getXmlFragment(noteFragment);

async function setup(content?: JSONContent, applyDelay = 10) {
  const [here, there] = [await noteDevice(), await noteDevice()];
  const [session, other] = [await here.open(), await there.open()];
  if (content) {
    write(session, content);
    await session.flush();
    await here.sendTo(there);
  }
  const start = async () => {
    const started = await startMarkdownSession({ session, markdown, applyDelay });
    assert.ok(started.status === 'open');
    return started;
  };
  const saved = async (reason: string) => {
    const entry = (await here.history()).find(version => version.reason === reason);
    return entry && readNoteText(versionDoc(await here.versions.state(entry.versionId))).text;
  };
  /** Another device's edit, received here. */
  const elsewhere = async (next: JSONContent) => { write(other, next); await other.flush(); await there.sendTo(here); };
  return { here, session, start, saved, elsewhere };
}

test('opening and leaving without typing changes nothing and saves no version', async () => {
  const { session, start, saved } = await setup(lines('- not a list', 'costs $5'));
  session.doc.on('updateV2', () => assert.fail('the document changed'));
  await (await start()).finish();
  assert.equal(await saved('before-markdown'), undefined);
});

test('the text before the first edit is saved as a version, even when Markdown closes at once', async () => {
  const { session, start, saved } = await setup(lines('one'));
  const editing = await start();
  editing.update('two');
  await editing.finish();
  assert.equal(shown(session), 'two');
  assert.equal(await saved('before-markdown'), 'one');
});

test('Undo reaches back through a Markdown edit to the edits before it', async () => {
  const { session, start } = await setup(lines('one'));
  const history = undoHistory(session.doc);
  const fragment = blocks(session);
  startBlockSession(fragment, markdown.schema, readBlocks(fragment), ySyncPluginKey).apply(lines('one two'), () => {});
  history.stopCapturing();
  // As when the editor goes.
  history.destroy();
  const editing = await start();
  editing.update('one two three');
  await editing.finish();
  assert.equal(shown(session), 'one two three');
  history.undo();
  assert.equal(shown(session), 'one two');
  history.undo();
  assert.equal(shown(session), 'one');
});

test('a new note can be written as Markdown', async () => {
  const { session, start } = await setup();
  const editing = await start();
  assert.equal(editing.text, '');
  editing.update('# Title\n\n- item');
  await editing.finish();
  assert.deepEqual(blocks(session).toArray().map(block => (block as { nodeName: string }).nodeName), ['heading', 'bulletList']);
});

test('typing is applied once it pauses', async () => {
  const { session, start } = await setup(lines('one'));
  const editing = await start();
  editing.update('one two');
  assert.equal(shown(session), 'one');
  await wait(50);
  assert.equal(shown(session), 'one two');
});

test('an edit elsewhere during Markdown editing is kept', async () => {
  const { session, start, elsewhere } = await setup(lines('one', 'two'));
  const editing = await start();
  await elsewhere(lines('one', 'two', 'from elsewhere'));
  editing.update('one edited\n\ntwo');
  await editing.finish();
  assert.equal(shown(session), 'one edited\ntwo\nfrom elsewhere');
});

test('the first Markdown edit saves text that arrived from elsewhere after Markdown opened', async () => {
  const { session, start, saved, elsewhere } = await setup(lines('the red cat'));
  const editing = await start();
  await elsewhere(lines('the blue cat'));
  editing.update('the green cat');
  await editing.finish();
  assert.equal(shown(session), 'the green cat');
  assert.equal(await saved('before-markdown') ?? await saved('before-merge'), 'the blue cat');
});

test('both editing one block saves the other’s text as a version', async () => {
  const { session, start, saved, elsewhere } = await setup(lines('the red cat'));
  const editing = await start();
  editing.update('the red cats');
  await wait(50);
  await elsewhere(lines('the blue cat'));
  editing.update('the green cat');
  await editing.finish();
  assert.equal(shown(session), 'the green cat');
  assert.equal(await saved('before-merge'), 'the blue cats');
});

test('a note whose blocks don’t match up, or with newer content, isn’t opened', async () => {
  const { session } = await setup(lines('one'));
  const lossy = { ...markdown, serialize: () => 'one\n\ntwo' };
  assert.equal((await startMarkdownSession({ session, markdown: lossy })).status, 'unsafe');
  assert.equal((await startMarkdownSession({ session: { ...session, getState: () => ({ save: 'saved', readOnly: true }) }, markdown })).status, 'unsafe');
  assert.equal(shown(session), 'one');
});

test('editing one paragraph leaves a note’s typed web address and bold spacing elsewhere unchanged', async () => {
  const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, ...marks.length && { marks: marks.map(type => ({ type })) } });
  const { session, start } = await setup({ type: 'doc', content: [
    { type: 'paragraph', content: [text('see https://example.com now')] },
    { type: 'paragraph', content: [text('a'), text(' bold ', 'bold'), text('b')] }, { type: 'paragraph', content: [text('edit me')] }] });
  const before = readBlocks(blocks(session)).content!.slice(0, 2);
  const editing = await start();
  editing.update(editing.text.replace('edit me', 'edited'));
  await editing.finish();
  assert.deepEqual(readBlocks(blocks(session)).content!.slice(0, 2), before);
  assert.match(shown(session), /\nedited$/);
});

test('closing the page or the note mid-edit saves the last text', async () => {
  const { here, session, start } = await setup(lines('one'), 60_000);
  const editing = await start();
  editing.update('one two');
  await session.flush();
  assert.equal(shown(await here.open()), 'one two');
  editing.update('one two three');
  await session.close();
  assert.equal(shown(await here.open()), 'one two three');
});

test('an equation block still being typed loses no other text', async () => {
  const { session, start, elsewhere } = await setup({ type: 'doc', content: [...lines('one', 'two', 'three').content!, { type: 'blockMath', attrs: { latex: 'x' } }] });
  const editing = await start();
  editing.update(editing.text.replace('one', () => 'one\n\n$$\ny'));
  await wait(50);
  assert.match(shown(session), /^one\ntwo\nthree/);
  await elsewhere({ type: 'doc', content: [...lines('one', 'two changed', 'three').content!, { type: 'blockMath', attrs: { latex: 'x' } }] });
  editing.update(editing.text.replace('one', () => 'one\n\n$$\ny\n$$'));
  await wait(50);
  assert.equal(shown(session), 'one\ny\ntwo changed\nthree\nx');
});

test('a half-typed table or code fence loses no other text', async () => {
  const { session, start, elsewhere, saved } = await setup(lines('one', 'two', 'three'));
  const editing = await start();
  editing.update('one\n\n| a | b |\n| -\n\ntwo\n\nthree');
  await wait(50);
  assert.match(shown(session), /^one\n[^]*\ntwo\nthree$/);
  await elsewhere(lines('one', 'two', 'three', 'four'));
  editing.update('one\n\n```\ncode\n\ntwo\n\nthree');
  await wait(50);
  assert.match(shown(session), /\ntwo\nthree\nfour$/);
  editing.update('one\n\n```\ncode\n```\n\ntwo\n\nthree');
  await wait(50);
  assert.equal(shown(session), 'one\ncode\ntwo\nthree\nfour');
  editing.update('one\n\n```\ncode\n\ntwo\n\nthree');
  await editing.finish();
  assert.match(shown(session), /two\n\nthree\nfour$/);
  assert.equal(await saved('before-markdown'), 'one\ntwo\nthree');
});
