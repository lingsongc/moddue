// A note on its own page: a way back to its folder, its title, its text and the files in it, and tabs for editing it as
// text or as Markdown, and a menu with its earlier versions, Move to…, Copy and Delete. A note opened from a search goes back
// to its results. The title is saved when the user leaves it, not while typing, because each save is a change that syncs. A note deleted while open can be restored here.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowLeft, FileMd, SquarePen } from '@keyline-icons/react';
import { FileMd as FileMdFill, SquarePen as SquarePenFill } from '@keyline-icons/react/fill';
import { VisuallyHidden } from 'react-aria-components';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Tabs } from '../../../components/Tabs/Tabs';
import { showToast } from '../../../components/Toast/toastQueue';
import { go, openedNewNote, pathFor, placePath, searchOpenedFrom } from '../../../shell/navigation';
import { keepNotePlace, notePlace } from '../../../shell/notesReturn';
import { ModuleDeletedError } from '../../../sync/liveRecords';
import type { Place } from '../../../sync/placement';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { noteRepository } from '../data-access/noteStore';
import { noteTitle } from '../domain/note';
import { holdItems, moveItems, removeItems } from '../itemCommands';
import { foldText, hasWords, searchWords } from '../noteSearch';
import { moduleName, useNote, useNotesLibrary, type OpenNote } from '../useNotes';
import { MoveToDialog } from './MoveToDialog';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import styles from './NotePage.module.css';

type NotePageProps = { className?: string; noteId: string; presentation: Presentation };

export function NotePage({ noteId, ...props }: NotePageProps) {
  const { query, retry } = useNote(noteId);
  if (query.status === 'loading') return <p role="status">Loading note…</p>;
  if (query.status === 'failed') return <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Try again</Button>}>Couldn’t load this note.</InlineNotice>;
  if (!query.value) return <div className={styles.missing}>
    <InlineNotice tone="info">This note isn’t on this device.</InlineNotice>
    <div><Button onPress={() => go(pathFor('notes'))}>Show notes</Button></div>
  </div>;
  return <LoadedNote {...props} open={query.value} />;
}

function LoadedNote({ open: { note, deleted, folder }, className, presentation }: Omit<NotePageProps, 'noteId'> & { open: OpenNote }) {
  const timetable = useSavedTimetable();
  const heading = useRef<HTMLHeadingElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const editor = useRef<NoteEditorHandle>(null);
  // What is typed in the title until the saved title catches up with it.
  const [draft, setDraft] = useState<string | null>(null);
  const [isMarkdown, setIsMarkdown] = useState(() => notePlace(note.id)?.isMarkdown ?? false);
  useEffect(() => { keepNotePlace({ noteId: note.id, isMarkdown }); }, [note.id, isMarkdown]);
  const [isMoving, setIsMoving] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [problem, setProblem] = useState<{ message: string; retry(): void } | null>(null);
  const modules = timetable.status === 'loaded' ? timetable.saved?.modules.map(item => item.record) ?? [] : [];
  const [search] = useState(searchOpenedFrom);
  // A note found by its title opens at its start, not at the same words further down.
  const sought = useRef(search !== null && !hasWords(foldText(note.title), searchWords(search)) ? search : null);
  const back = search !== null ? 'Search results' : folder?.name ?? (note.moduleId === null ? 'Notes' : moduleName(modules, note.moduleId));
  const place = { moduleId: note.moduleId, folderId: folder?.id ?? null };
  const goBack = () => { if (search !== null) history.back(); else go(placePath(place)); };

  const saveTitle = async (): Promise<boolean> => {
    const title = draft?.trim();
    if (title === undefined || title === note.title || deleted) return true;
    try {
      await noteRepository.rename(note.id, title);
      setProblem(null);
      return true;
    } catch {
      setProblem({ message: 'Couldn’t save the title. Try again.', retry: () => { void saveLatestTitle(); } });
      return false;
    }
  };
  const saveLatestTitle = useEffectEvent(saveTitle);
  useEffect(() => {
    const save = () => { void saveLatestTitle(); };
    const hide = () => { if (document.visibilityState === 'hidden') save(); };
    addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', hide);
      save();
    };
  }, []);
  useEffect(() => {
    if (document.activeElement !== titleField.current) setDraft(null);
  }, [note.title]);
  // A note just created is named first; any other page opens on its heading.
  useEffect(() => { (openedNewNote() && titleField.current ? titleField.current : heading.current)?.focus(); }, []);

  const restore = async () => {
    setProblem(null);
    try {
      await noteRepository.restore(note.id);
    } catch (error) {
      setProblem({ message: error instanceof ModuleDeletedError ? 'The module this note is in was deleted. Restore it first.' : 'Couldn’t restore this note. Try again.',
        retry: () => { void restore(); } });
    }
  };
  const remove = async () => {
    if (await saveTitle() && await removeItems([{ type: 'note', id: note.id }], noteTitle(note))) goBack();
  };

  const act = (action: string) => {
    if (action === 'delete') { void remove(); return; }
    if (action === 'move') { setIsMoving(true); return; }
    if (action === 'copy') {
      holdItems('copy', [{ type: 'note', id: note.id }], [noteTitle(note)]);
      showToast({ message: `${noteTitle(note)} copied. Open a folder in Notes to paste it.` });
      return;
    }
    // Markdown edits go into the note first, so a restore doesn't meet them half-way.
    setIsMarkdown(false);
    setIsHistoryOpen(action === 'history');
  };

  return <article className={[styles.page, className].filter(Boolean).join(' ')}>
    <VisuallyHidden><h1 ref={heading} tabIndex={-1}>{noteTitle(note)}</h1></VisuallyHidden>
    <div className={styles.top}>
      <Button variant="plain" icon={<ArrowLeft />} onPress={goBack}>{back}</Button>
      {!deleted && <div className={styles.actions}>
        <Tabs aria-label="Edit as" size="small" iconOnly panelClassName={styles.noPanel} selectedKey={isMarkdown ? 'markdown' : 'editor'}
          onSelectionChange={key => { setIsMarkdown(key === 'markdown'); setIsHistoryOpen(false); }}
          items={[
            { id: 'editor', label: 'Editor', icon: <SquarePen />, selectedIcon: <SquarePenFill />, children: null },
            { id: 'markdown', label: 'Markdown', icon: <FileMd />, selectedIcon: <FileMdFill />, children: null },
          ]} />
        <ActionMenu triggerLabel="Note actions" triggerStyle="plain" items={[
          { id: 'history', label: 'Version history' },
          { id: 'move', label: 'Move to…' },
          { id: 'copy', label: 'Copy' },
          { id: 'delete', label: 'Delete', isDestructive: true, separatorBefore: true },
        ]} onAction={act} />
      </div>}
    </div>
    {deleted && <InlineNotice tone="info" action={<Button variant="text" expandTouchTarget onPress={() => { void restore(); }}>Restore</Button>}>This note was deleted.</InlineNotice>}
    {problem && <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={problem.retry}>Try again</Button>}>{problem.message}</InlineNotice>}
    <div className={styles.heading}>
      <input ref={titleField} className={styles.title} aria-label="Title" placeholder="Untitled" enterKeyHint="next" readOnly={deleted} value={draft ?? note.title}
        onChange={event => setDraft(event.target.value)} onBlur={() => { void saveTitle(); }}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          editor.current?.focus();
        }} />
    </div>
    <NoteEditor ref={editor} noteId={note.id} place={place} sought={sought} isDeleted={deleted} presentation={presentation}
      isMarkdown={isMarkdown} onMarkdownClose={() => setIsMarkdown(false)} isHistoryOpen={isHistoryOpen} onHistoryClose={() => setIsHistoryOpen(false)} />
    {isMoving && <MoveNote note={note} from={place} presentation={presentation} onClose={() => setIsMoving(false)} />}
  </article>;
}

type MoveNoteProps = { note: OpenNote['note']; from: Place; presentation: Presentation; onClose(): void };

function MoveNote({ note, from, presentation, onClose }: MoveNoteProps) {
  const { query } = useNotesLibrary();
  const items = [{ type: 'note', id: note.id }] as const;
  const fail = useEffectEvent(() => {
    showToast({ message: 'Couldn’t load your folders. Try again.', tone: 'error' });
    onClose();
  });
  useEffect(() => { if (query.status === 'failed') fail(); }, [query.status]);
  if (query.status !== 'loaded') return null;
  return <MoveToDialog presentation={presentation} items={items} from={from} library={query.value} onClose={onClose}
    onMove={to => { onClose(); void moveItems(items, noteTitle(note), to); }} />;
}
