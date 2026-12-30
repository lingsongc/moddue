// The files a note's text holds, read together so each badge doesn't ask for its own, with opening and downloading them and
// the dialogs those need. Something going wrong is said in a message, as the badge may be scrolled out of sight.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Doc } from 'yjs';
import type { Presentation } from '../../components/Dialog/DialogOrSheet';
import { showToast } from '../../components/Toast/toastQueue';
import { useLocalQuery } from '../../data/localQueries';
import { readNoteText } from '../../sync/notes/noteText';
import type { FileState } from '../files/components/FileBadge';
import { useFileActions } from '../files/components/useFileActions';
import { attachmentRepository } from '../files/data-access/attachmentStore';
import type { ListedFile } from '../files/data-access/attachmentRepository';
import { fileGoneMessage } from '../files/openFile';
import type { NoteFiles } from './editor/noteEditing';

const readDelay = 200;

/** The IDs of the files in the text, read again shortly after it changes. */
export function useFileIds(doc: Doc): readonly string[] {
  const [ids, setIds] = useState<readonly string[]>(() => readNoteText(doc).fileIds);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      timer = undefined;
      const { fileIds } = readNoteText(doc);
      setIds(current => current.join() === fileIds.join() ? current : fileIds);
    };
    const changed = () => { timer ??= setTimeout(read, readDelay); };
    read();
    doc.on('updateV2', changed);
    return () => {
      clearTimeout(timer);
      doc.off('updateV2', changed);
    };
  }, [doc]);
  return ids;
}

export function useNoteFiles(ids: readonly string[], presentation: Presentation): { files: NoteFiles; dialogs: ReactNode } {
  const wanted = useMemo(() => [...ids].sort(), [ids]);
  const { query } = useLocalQuery(['attachments', 'note-files', ...wanted], async () =>
    ({ ids: wanted, files: wanted.length ? (await attachmentRepository.listByIds(wanted)).files : [] }));
  const actions = useFileActions(presentation);
  const { problem, setProblem } = actions;
  useEffect(() => {
    if (!problem) return;
    showToast({ message: problem, tone: 'error' });
    setProblem(null);
  }, [problem, setProblem]);

  // Files already read stay shown while a changed set of them is read.
  const [read, setRead] = useState<ReadonlyMap<string, FileState>>(new Map());
  useEffect(() => {
    if (query.status !== 'loaded') return;
    const found = new Map(query.value.files.map(file => [file.attachment.id, file]));
    setRead(new Map(query.value.ids.map(id => [id, found.get(id) ?? 'missing'])));
  }, [query]);

  const latest = useRef(actions);
  latest.current = actions;
  const open = useCallback((file: FileState) => {
    if (file === 'missing') showToast({ message: fileGoneMessage, tone: 'error' });
    else if (file !== 'loading') void latest.current.open(file);
  }, []);
  const download = useCallback((file: ListedFile, options?: { original: boolean }) => { void latest.current.saveCopies([file], options); }, []);
  const files = useMemo<NoteFiles>(() => ({ find: id => read.get(id) ?? 'loading', open, download }), [read, open, download]);
  return { files, dialogs: actions.dialogs };
}
