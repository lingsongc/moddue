// A note's text as plain Markdown. Edits go into the note shortly after typing stops, and at once when the note is saved or
// this closes. A note that can't be written as Markdown without losing something goes back to the editor and says so.
import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { showToast } from '../../../components/Toast/toastQueue';
import { startMarkdownSession, type MarkdownSession } from './markdownSession';
import { createNoteMarkdown } from './noteMarkdown';
import type { NoteSession } from './noteSession';
import styles from './MarkdownEditor.module.css';

type MarkdownEditorProps = { ref?: Ref<{ focus(): void }>; session: NoteSession; isDeleted: boolean; onClose(): void };

export function MarkdownEditor({ ref, session, isDeleted, onClose }: MarkdownEditorProps) {
  const { readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [editing, setEditing] = useState<MarkdownSession | null>(null);
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }), []);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let left = false;
    let opened: MarkdownSession | null = null;
    const refuse = (message: string) => { showToast({ message, tone: 'error' }); close.current(); };
    startMarkdownSession({ session, markdown: createNoteMarkdown() }).then(started => {
      if (started.status === 'unsafe') {
        // The note itself already says when it holds newer content.
        if (!left && session.getState().readOnly) close.current();
        else if (!left) refuse('This note can’t be edited as Markdown without losing formatting.');
      } else if (left) void started.finish().catch(() => {});
      else {
        opened = started;
        setText(started.text);
        setEditing(started);
      }
    }, () => { if (!left) refuse('Couldn’t open this note as Markdown. Try again.'); });
    return () => {
      left = true;
      opened?.finish().catch(() => showToast({ message: 'Couldn’t save your last changes to a note.', tone: 'error' }));
    };
  }, [session]);

  if (!editing) return <p role="status">Loading note…</p>;
  return <textarea ref={field} className={styles.source} aria-label="Note text as Markdown" spellCheck={false} autoCapitalize="off" readOnly={isDeleted || readOnly}
    value={text} onChange={event => {
      setText(event.target.value);
      editing.update(event.target.value);
    }} />;
}
