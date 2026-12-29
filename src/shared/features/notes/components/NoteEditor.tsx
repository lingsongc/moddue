// A note's text: opens its saved text, edits it with the toolbar floating below it and keeps it saved. It accepts typing only once the saved
// text has been drawn, and never while the note is deleted or holds content from a newer version of Moddue.
import 'katex/dist/katex.min.css';
import { lazy, Suspense, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Ref, type RefObject } from 'react';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { keepNotePlace, notePlace } from '../../../shell/notesReturn';
import { noteFragment } from '../../../sync/notes/noteText';
import { announceNoteText, noteTextStore, noteVersionStore, onNoteTextChange } from '../data-access/noteStore';
import { OpenComposition } from '../editor/composition';
import { noteContentVersion } from '../editor/noteExtensions';
import { openNoteSession, type NoteSession } from '../editor/noteSession';
import { NoteHints, showFound } from '../editor/noteHints';
import { undoHistory } from '../editor/noteUndo';
import { noteViewExtensions } from '../editor/noteViews';
import { searchWords } from '../noteSearch';
import type { Place } from '../../../sync/placement';
import { useEditingMark } from '../editor/editingMark';
import { createFileSearch } from '../editor/fileSearch';
import { holdPosition, type HeldPosition } from '../editor/noteInsertion';
import { NoteEditingContext, type NoteFiles } from '../editor/noteEditing';
import { keepUnsaved, recoverUnsaved } from '../data-access/unsavedText';
import { useFileIds, useNoteFiles } from '../useNoteFiles';
import { MathToolbar } from './MathToolbar';
import { NoteFileRow } from './NoteFileRow';
import { NoteToolbar } from './NoteToolbar';
import { withNoteViews } from './withNoteViews';
import { VersionHistory } from './VersionHistory';
import { useNoteEditingTools, type NoteInput } from './useNoteEditingTools';
import styles from './NoteEditor.module.css';

const MarkdownEditor = lazy(() => import('../editor/MarkdownEditor').then(module => ({ default: module.MarkdownEditor })));

export type NoteEditorHandle = { focus(): void };
// The width all the formatting tools need in one row.
const fullToolbarWidth = 744;
const toolbarClearance = { top: 16, right: 0, bottom: 180, left: 0 };
type NoteEditorProps = { ref?: Ref<NoteEditorHandle>; noteId: string;
  /** Where the note is, so its pasted images are kept with it. */
  place: Place; isDeleted: boolean; presentation: Presentation;
  /** What was searched for when the note was opened; taken once it has been shown in the text. */
  sought: RefObject<string | null>;
  isMarkdown: boolean; onMarkdownClose(): void;
  isHistoryOpen: boolean; onHistoryClose(): void };

export function NoteEditor({ ref, noteId, place, sought, isDeleted, presentation, isMarkdown, onMarkdownClose, isHistoryOpen, onHistoryClose }: NoteEditorProps) {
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

  if (failed) return <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={() => { setFailed(false); setAttempt(count => count + 1); }}>Try again</Button>}>
    Couldn’t open this note’s text.
  </InlineNotice>;
  if (!session) return <p role="status">Loading note…</p>;
  return <OpenedNote ref={ref} {...{ session, place, sought, isDeleted, presentation, isMarkdown, onMarkdownClose, isHistoryOpen, onHistoryClose }} />;
}

function OpenedNote({ ref, session, place, sought, isDeleted, presentation, isMarkdown, onMarkdownClose, isHistoryOpen, onHistoryClose }: Omit<NoteEditorProps, 'noteId'> & { session: NoteSession }) {
  const fileIds = useFileIds(session.doc);
  const { files, dialogs } = useNoteFiles(fileIds, presentation);
  const text = useRef<NoteEditorHandle>(null);
  useImperativeHandle(ref, () => ({ focus: () => text.current?.focus() }), []);
  return <>
    <NoteFileRow noteId={session.noteId} inText={fileIds} files={files} canEdit={!isDeleted} onEmptied={() => text.current?.focus()} />
    {isMarkdown ? <Suspense fallback={<p role="status">Loading note…</p>}>
      <SessionNotices session={session} />
      <MarkdownEditor ref={text} session={session} isDeleted={isDeleted} onClose={onMarkdownClose} />
    </Suspense> : <SessionEditor ref={text} session={session} place={place} sought={sought} isDeleted={isDeleted} presentation={presentation} files={files} />}
    {isHistoryOpen && <VersionHistory session={session} isDeleted={isDeleted} presentation={presentation} onClose={onHistoryClose} />}
    {dialogs}
  </>;
}

function SessionNotices({ session }: { session: NoteSession }) {
  const { save, readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  return <>
    {readOnly && <InlineNotice tone="info">This note was edited in a newer version of Moddue. Update to edit it.</InlineNotice>}
    {save === 'failed' && <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={() => { session.retry().catch(() => {}); }}>Try again</Button>}>
      Couldn’t save. Your text is still here.
    </InlineNotice>}
  </>;
}

type SessionEditorProps = Pick<NoteEditorProps, 'ref' | 'place' | 'sought' | 'isDeleted' | 'presentation'> & { session: NoteSession; files: NoteFiles };

function SessionEditor({ ref, session, place, sought, isDeleted, presentation, files }: SessionEditorProps) {
  const { readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [ready, setReady] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEditingMark(root);
  const canEdit = ready && !readOnly && !isDeleted;
  const input = useRef<NoteInput | null>(null);
  const [search] = useState(createFileSearch);
  const extensions = useMemo(() => [...withNoteViews(noteViewExtensions()), search.extension, NoteHints, OpenComposition,
    Collaboration.configure({ document: session.doc, field: noteFragment, yUndoOptions: { undoManager: undoHistory(session.doc) }, onFirstRender: () => setReady(true) })], [session, search]);
  const editor = useEditor({ extensions, editable: false, shouldRerenderOnTransaction: false,
    // The cursor is kept scrolled clear of the floating toolbar.
    editorProps: {
      handlePaste: (_, event) => input.current?.paste(event) ?? false,
      handleDrop: (_, event, __, moved) => !moved && (input.current?.drop(event) ?? false),
      handleKeyDown: (_, event) => input.current?.keyDown(event) ?? false,
      scrollThreshold: toolbarClearance, scrollMargin: toolbarClearance, attributes: { class: styles.text, role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note text' } } }, [extensions]);
  useEffect(() => { editor?.setEditable(canEdit, false); }, [editor, canEdit]);
  const { editing, math, insert, dialogs } = useNoteEditingTools({ editor, canEdit, place, presentation, input, files, search });
  // Coming back to the note finds the text as it was left. A phone keeps its keyboard down until the text is tapped.
  useNotePlace(editor, session.noteId, ready);
  useEffect(() => {
    if (!editor || !ready || sought.current === null) return;
    const words = searchWords(sought.current);
    sought.current = null;
    showFound(editor, words);
  }, [editor, ready, sought]);
  const isCompact = useNarrowerThan(root, fullToolbarWidth);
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
    {editor && !readOnly && !isDeleted && <div ref={bar} className={styles.bar} data-note-toolbar
      // Pressing between the tools leaves the cursor, and a phone's keyboard, where they are. React also reports presses in
      // the dialogs the tools open, which are elsewhere on the page.
      onMouseDown={event => {
        const target = event.target as Element;
        if (event.currentTarget.contains(target) && !target.closest('button')) event.preventDefault();
      }}>{math ? <MathToolbar math={math} /> : <NoteToolbar editor={editor} isCompact={isCompact} isDisabled={!canEdit} presentation={presentation} insert={insert} />}</div>}
    {dialogs}
  </div>;
}

function useNarrowerThan(element: RefObject<HTMLElement | null>, width: number): boolean {
  const [isNarrower, setIsNarrower] = useState(false);
  useLayoutEffect(() => {
    const measure = () => setIsNarrower(element.current!.clientWidth < width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [element, width]);
  return isNarrower;
}

type Cursor = { anchor: HeldPosition; head: HeldPosition };

function useNotePlace(editor: Editor | null, noteId: string, ready: boolean): void {
  const edited = useRef(false);
  useEffect(() => {
    const place = notePlace(noteId);
    if (!editor || !ready || !place) return;
    const cursor = place.cursor as Cursor | null;
    const anchor = cursor?.anchor(editor.state) ?? null;
    const head = cursor?.head(editor.state) ?? null;
    if (anchor !== null && head !== null) {
      edited.current = true;
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.between(editor.state.doc.resolve(anchor), editor.state.doc.resolve(head))));
      if (matchMedia('(pointer: fine)').matches && !document.documentElement.hasAttribute('data-touch-first')) editor.view.dom.focus({ preventScroll: true });
    }
    document.scrollingElement?.scrollTo({ top: place.scroll, behavior: 'instant' });
  }, [editor, noteId, ready]);
  useLayoutEffect(() => {
    if (!editor || !ready) return;
    const focused = () => { edited.current = true; };
    editor.on('focus', focused);
    // Read before the page changes, while it is still as tall as it was.
    return () => {
      editor.off('focus', focused);
      const { anchor, head } = editor.state.selection;
      const cursor: Cursor | null = edited.current ? { anchor: holdPosition(editor.state, anchor), head: holdPosition(editor.state, head) } : null;
      keepNotePlace({ noteId, scroll: document.scrollingElement?.scrollTop ?? 0, cursor });
    };
  }, [editor, noteId, ready]);
}
