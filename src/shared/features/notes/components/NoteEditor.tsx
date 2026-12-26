// A note's text: opens its saved text, edits it with the toolbar floating below it and keeps it saved. It accepts typing only once the saved
// text has been drawn, and never while the note is deleted or holds content from a newer version of Moddue.
import 'katex/dist/katex.min.css';
import { lazy, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Selection } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { noteFragment } from '../../../sync/notes/noteText';
import { announceNoteText, noteTextStore, noteVersionStore, onNoteTextChange } from '../data-access/noteStore';
import { noteContentVersion } from '../editor/noteExtensions';
import { openNoteSession, type NoteSession } from '../editor/noteSession';
import { noteViewExtensions } from '../editor/noteViews';
import type { Place } from '../../../sync/placement';
import { useEditingMark } from '../editor/editingMark';
import { withEquationViews } from '../editor/EquationView';
import { NoteEditingContext } from '../editor/noteEditing';
import { keepUnsaved, recoverUnsaved } from '../data-access/unsavedText';
import { withImageView } from '../editor/NoteImageView';
import { withChecklistView } from './ChecklistItemView';
import { MathToolbar } from './MathToolbar';
import { NoteToolbar } from './NoteToolbar';
import { VersionHistory } from './VersionHistory';
import { useNoteEditingTools, type NoteInput } from './useNoteEditingTools';
import styles from './NoteEditor.module.css';

const MarkdownEditor = lazy(() => import('../editor/MarkdownEditor').then(module => ({ default: module.MarkdownEditor })));

export type NoteEditorHandle = { focus(): void };
const toolbarClearance = { top: 16, right: 0, bottom: 180, left: 0 };
type NoteEditorProps = { ref?: Ref<NoteEditorHandle>; noteId: string;
  /** Where the note is, so its pasted images are kept with it. */
  place: Place; isDeleted: boolean; presentation: Presentation;
  isMarkdown: boolean; onMarkdownClose(): void;
  isHistoryOpen: boolean; onHistoryClose(): void };

export function NoteEditor({ ref, noteId, place, isDeleted, presentation, isMarkdown, onMarkdownClose, isHistoryOpen, onHistoryClose }: NoteEditorProps) {
  const [session, setSession] = useState<NoteSession | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let left = false;
    const opening = recoverUnsaved(noteTextStore).catch(() => {}).then(() => openNoteSession(noteId, { store: noteTextStore, versions: noteVersionStore, onTextChange: onNoteTextChange, announce: announceNoteText }));
    opening.then(opened => { if (left) return; current = opened; setSession(opened); }, () => { if (!left) setFailed(true); });
    let current: NoteSession | null = null;
    // The app may not come back, so its text is kept at once, saved, and uploads without waiting.
    const leave = () => {
      if (!current) return;
      const kept = keepUnsaved(noteId, current.unsaved(), noteContentVersion);
      void current.flush().then(() => { kept.forget(); return noteTextStore.release(noteId); }).catch(() => {});
    };
    const hide = () => { if (document.visibilityState === 'hidden') leave(); };
    addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      left = true;
      removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hide);
      setSession(null);
      setFailed(false);
      opening.then(opened => opened.close().catch(() => showToast({ message: 'Couldn’t save your last changes to a note.', tone: 'error' })), () => {});
    };
  }, [noteId, attempt]);

  if (failed) return <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={() => { setFailed(false); setAttempt(count => count + 1); }}>Try again</Button>}>
    Couldn’t open this note’s text.
  </InlineNotice>;
  if (!session) return <p role="status">Loading note…</p>;
  return <>
    {isMarkdown ? <Suspense fallback={<p role="status">Loading note…</p>}>
      <SessionNotices session={session} />
      <MarkdownEditor ref={ref} session={session} isDeleted={isDeleted} onClose={onMarkdownClose} />
    </Suspense> : <SessionEditor ref={ref} session={session} place={place} isDeleted={isDeleted} presentation={presentation} />}
    {isHistoryOpen && <VersionHistory session={session} isDeleted={isDeleted} presentation={presentation} onClose={onHistoryClose} />}
  </>;
}

function SessionNotices({ session }: { session: NoteSession }) {
  const { save, readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  return <>
    {readOnly && <InlineNotice tone="info">This note was edited in a newer version of Moddue. Update to edit it.</InlineNotice>}
    {save === 'failed' && <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={() => { session.retry().catch(() => {}); }}>Try again</Button>}>
      Couldn’t save. Your text is still here.
    </InlineNotice>}
  </>;
}

type SessionEditorProps = Pick<NoteEditorProps, 'ref' | 'place' | 'isDeleted' | 'presentation'> & { session: NoteSession };

function SessionEditor({ ref, session, place, isDeleted, presentation }: SessionEditorProps) {
  const { readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [ready, setReady] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEditingMark(root);
  const canEdit = ready && !readOnly && !isDeleted;
  const input = useRef<NoteInput | null>(null);
  const extensions = useMemo(() => [...withImageView(withEquationViews(withChecklistView(noteViewExtensions()))),
    Collaboration.configure({ document: session.doc, field: noteFragment, onFirstRender: () => setReady(true) })], [session]);
  const editor = useEditor({ extensions, editable: false, shouldRerenderOnTransaction: false,
    // The cursor is kept scrolled clear of the floating toolbar.
    editorProps: {
      handlePaste: (_, event) => input.current?.paste(event) ?? false,
      handleDrop: (_, event, __, moved) => !moved && (input.current?.drop(event) ?? false),
      handleKeyDown: (_, event) => input.current?.keyDown(event) ?? false,
      scrollThreshold: toolbarClearance, scrollMargin: toolbarClearance, attributes: { class: styles.text, role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note text' } } }, [extensions]);
  useEffect(() => { editor?.setEditable(canEdit, false); }, [editor, canEdit]);
  const { editing, math, insert, dialogs } = useNoteEditingTools({ editor, canEdit, place, presentation, input });
  // Tiptap's own focus command waits for the next frame, and keys typed before it would still go to the title.
  useImperativeHandle(ref, () => ({ focus: () => {
    if (!editor) return;
    editor.commands.setTextSelection(Selection.atStart(editor.state.doc));
    editor.view.focus();
  } }), [editor]);

  // The on-screen keyboard can cover the bottom of the page, and the toolbar stays above what it covers.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const follow = () => bar.current?.style.setProperty('--keyboard-overlap', `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`);
    viewport.addEventListener('resize', follow);
    viewport.addEventListener('scroll', follow);
    return () => {
      viewport.removeEventListener('resize', follow);
      viewport.removeEventListener('scroll', follow);
    };
  }, []);

  return <div ref={root} className={styles.editor} data-note-editor>
    <SessionNotices session={session} />
    <NoteEditingContext value={editing}><EditorContent editor={editor} className={styles.content} /></NoteEditingContext>
    {editor && !readOnly && !isDeleted && <div ref={bar} className={styles.bar}>{math ? <MathToolbar math={math} /> : <NoteToolbar editor={editor} isDisabled={!canEdit} presentation={presentation} insert={insert} />}</div>}
    {dialogs}
  </div>;
}
