// Edits an open note as Markdown. The note is compared with how Markdown gives it back, so only blocks the user edits
// change, and edits from other devices to other blocks stay. The note is saved as a version before its first edit, and so is text
// from elsewhere that an edit replaces.
import { noteFragment } from '../../../sync/notes/noteText';
import { readBlocks, startBlockSession } from './blockMerge';
import { throughMarkdown, type NoteMarkdown } from './noteMarkdown';
import type { NoteSession } from './noteSession';
import { markdownEdit, undoHistory } from './noteUndo';

export type MarkdownSession = { status: 'open'; text: string;
  /** Takes the edited Markdown, which is applied shortly after typing stops, or when the note is saved or closed. */
  update(text: string): void;
  /** Applies the last text at once; resolves when it is saved. */
  finish(): Promise<void> };
type MarkdownOptions = { session: NoteSession; markdown: NoteMarkdown; applyDelay?: number };

/** 'unsafe' when the note can't be written as Markdown block for block. */
export async function startMarkdownSession({ session, markdown, applyDelay = 1_000 }: MarkdownOptions): Promise<MarkdownSession | { status: 'unsafe' }> {
  if (session.getState().readOnly) return { status: 'unsafe' };
  await session.flush();

  const fragment = session.doc.getXmlFragment(noteFragment);
  const written = write();
  if (!written) return { status: 'unsafe' };
  const blocks = startBlockSession(fragment, markdown.schema, written.base, markdownEdit);
  let waiting: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let versions: Promise<void> = Promise.resolve();

  const saveVersion = (reason: 'before-markdown' | 'before-merge') => {
    versions = Promise.all([versions, session.saveVersion(reason)]).then(() => {});
    versions.catch(() => { /* finish reports it. */ });
  };
  let edited = false;
  // Started here too, for a note opened straight in Markdown.
  undoHistory(session.doc);
  const apply = () => {
    clearTimeout(timer);
    if (waiting === null || session.getState().readOnly) return;
    const text = waiting;
    waiting = null;
    if (!edited && text === written.text) return;
    if (!edited) saveVersion('before-markdown');
    edited = true;
    blocks.apply(markdown.parse(text), () => saveVersion('before-merge'));
  };
  const stopApplying = session.beforeSaving(apply);

  return {
    status: 'open',
    text: written.text,
    update(text) {
      waiting = text;
      clearTimeout(timer);
      // A code block or equation still being typed would take in blocks below it.
      if (!hasOpenBlock(text)) timer = setTimeout(apply, applyDelay);
    },
    async finish() {
      apply();
      stopApplying();
      await session.flush();
      await versions;
    },
  };

  function write() {
    try {
      const content = markdown.schema.nodeFromJSON(readBlocks(fragment)).toJSON();
      const base = throughMarkdown(markdown, content);
      return base && { base, text: markdown.serialize(content) };
    } catch {
      return null;
    }
  }
}

function hasOpenBlock(text: string): boolean {
  let open: string | null = null;
  let inEquation = false;
  for (const line of text.split('\n')) {
    if (open === null && (inEquation || /^[\s>]*\$\$/.test(line))) {
      // Each $$ on the line ends an equation or begins one.
      if (line.split('$$').length % 2 === 0) inEquation = !inEquation;
      continue;
    }
    const [, fence, rest] = /^[\s>]*(?:(?:[-+*]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!fence) continue;
    if (open === null) { if (fence[0] === '~' || !rest.includes('`')) open = fence; }
    else if (fence[0] === open[0] && fence.length >= open.length && !rest.trim()) open = null;
  }
  return open !== null || inEquation;
}
