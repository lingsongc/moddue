// Earlier versions of a note, from every device, in one dialog: the list, then a read-only preview of the chosen one with
// Restore. Restoring adds the old text as a new edit and offers Undo while the note stays open.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Collaboration } from '@tiptap/extension-collaboration';
import { getSchema } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { ChevronRight } from '@keyline-icons/react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { noteFragment } from '../../../sync/notes/noteText';
import type { NoteVersion, VersionReason } from '../../../sync/notes/noteVersionFile';
import type { HistoryEntry } from '../../../sync/notes/versionHistory';
import { noteVersionStore, onNoteTextChange } from '../data-access/noteStore';
import { NoteEditingContext, type NoteEditing } from '../editor/noteEditing';
import { noteExtensions } from '../editor/noteExtensions';
import type { NoteSession } from '../editor/noteSession';
import { noteViewExtensions } from '../editor/noteViews';
import { canRestore, restoreVersion, versionDoc } from '../editor/restoreVersion';
import { useFileIds, useNoteFiles } from '../useNoteFiles';
import { noteImages } from './useNoteEditingTools';
import { withNoteViews } from './withNoteViews';
import editorStyles from './NoteEditor.module.css';
import styles from './VersionHistory.module.css';

type VersionHistoryProps = { session: NoteSession; isDeleted: boolean; presentation: Presentation; onClose(): void };

const reasonLabels: Record<VersionReason, string | undefined> = {
  edit: undefined,
  'before-markdown': 'Before Markdown editing',
  'before-restore': 'Before restoring an earlier version',
  'before-merge': 'Before combining changes',
};
const timeFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const nothing = () => {};
const previewing: Omit<NoteEditing, 'files'> = { canEdit: false, images: noteImages, editEquation: nothing, mathAt: () => null, describeImage: nothing, removeImage: nothing, removeFile: nothing };

export function VersionHistory({ session, isDeleted, presentation, onClose }: VersionHistoryProps) {
  const { readOnly } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [entries, setEntries] = useState<HistoryEntry[] | 'failed' | null>(null);
  const [version, setVersion] = useState<NoteVersion | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const { noteId } = session;

  useEffect(() => {
    let left = false;
    const load = () => noteVersionStore.history(noteId).then(loaded => { if (!left) setEntries(loaded); },
      () => { if (!left) setEntries(current => Array.isArray(current) ? current : 'failed'); });
    void load();
    const unsubscribe = onNoteTextChange(changedId => { if (changedId === noteId) void load(); });
    return () => { left = true; unsubscribe(); };
  }, [noteId]);

  // The row that was pressed is gone.
  useEffect(() => { if (version) back.current?.focus(); }, [version]);

  const show = async (versionId: string) => {
    setProblem(null);
    try {
      setVersion(await noteVersionStore.state(versionId));
    } catch {
      setProblem('Couldn’t open this version. Try again.');
    }
  };
  const restore = async (chosen: NoteVersion) => {
    setProblem(null);
    setIsRestoring(true);
    try {
      const { undo, keptChanges } = await restoreVersion(session, chosen, getSchema(noteExtensions()));
      const closeToast = showToast({ ...(keptChanges ? { message: 'Version restored.', tone: 'success' }
        : { message: 'Version restored, but the changes it replaced from another device couldn’t be saved. Undo brings them back.', tone: 'warning' }), action: { label: 'Undo', onPress: undo } });
      // Undo needs the open note.
      session.doc.once('destroy', closeToast);
      onClose();
    } catch {
      setProblem('Couldn’t restore this version. Try again.');
      setIsRestoring(false);
    }
  };

  const isNewer = version !== null && !canRestore(version);
  return <DialogOrSheet presentation={presentation} size="large" title={version ? timeFormat.format(Date.parse(version.savedAt)) : 'Version history'} isOpen
    onOpenChange={open => { if (!open) onClose(); }} footer={version ? <>
      <Button ref={back} variant="plain" isDisabled={isRestoring} onPress={() => { setProblem(null); setVersion(null); }}>Back</Button>
      <Button isDisabled={isRestoring || isNewer || isDeleted || readOnly} onPress={() => { void restore(version); }}>Restore</Button>
    </> : <Button onPress={onClose}>Close</Button>}>
    <div className={styles.body}>
      {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      {isNewer && <InlineNotice tone="info">This version was saved by a newer version of Moddue. Update to restore it.</InlineNotice>}
      {version ? <VersionPreview key={version.versionId} version={version} presentation={presentation} /> : <VersionList entries={entries} onChoose={versionId => { void show(versionId); }} />}
    </div>
  </DialogOrSheet>;
}

function VersionList({ entries, onChoose }: { entries: HistoryEntry[] | 'failed' | null; onChoose(versionId: string): void }) {
  if (entries === null) return <p role="status">Loading versions…</p>;
  if (entries === 'failed') return <InlineNotice tone="error">Couldn’t load earlier versions. Close this and try again.</InlineNotice>;
  if (entries.length === 0) return <p className={styles.empty}>No earlier versions yet. Versions are saved as you write and kept for 30 days.</p>;
  return <ul className={styles.list} aria-label="Earlier versions">
    {entries.map(({ versionId, savedAt, reason }) => <li key={versionId}>
      <AriaButton className={styles.row} onPress={() => onChoose(versionId)}>
        <span className={styles.label}>{timeFormat.format(savedAt)}</span>
        {reasonLabels[reason] && <span className={styles.detail}>{reasonLabels[reason]}</span>}
        <ChevronRight size={20} aria-hidden="true" className={styles.chevron} />
      </AriaButton>
    </li>)}
  </ul>;
}

function VersionPreview({ version, presentation }: { version: NoteVersion; presentation: Presentation }) {
  // Drawn from a copy, because drawing removes whatever this version of Moddue doesn't know.
  const doc = useMemo(() => versionDoc(version), [version]);
  const { files, dialogs } = useNoteFiles(useFileIds(doc), presentation);
  const editing = useMemo<NoteEditing>(() => ({ ...previewing, files }), [files]);
  const extensions = useMemo(() => [...withNoteViews(noteViewExtensions()), Collaboration.configure({ document: doc, field: noteFragment })], [doc]);
  const editor = useEditor({ extensions, editable: false, editorProps: { attributes: { class: editorStyles.text, 'aria-label': 'Text of this version' } } }, [extensions]);
  return <NoteEditingContext value={editing}><EditorContent editor={editor} />{dialogs}</NoteEditingContext>;
}
