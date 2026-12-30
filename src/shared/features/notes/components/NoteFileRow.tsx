// Badges under a note's title for the files linked to it from elsewhere, which have no place in its text. Shown only while
// there are some.
import { useEffect, useRef } from 'react';
import { showToast } from '../../../components/Toast/toastQueue';
import { FileBadge } from '../../files/components/FileBadge';
import { linkRepository } from '../../files/data-access/attachmentStore';
import { useLinkedFiles } from '../../files/useLinkedFiles';
import type { NoteFiles } from '../editor/noteEditing';
import styles from './NoteFileRow.module.css';

type NoteFileRowProps = { noteId: string; inText: readonly string[]; files: NoteFiles; canEdit: boolean;
  /** Takes focus when the last badge goes. */
  onEmptied(): void };

export function NoteFileRow({ noteId, inText, files, canEdit, onEmptied }: NoteFileRowProps) {
  const { query } = useLinkedFiles({ type: 'note', id: noteId });
  const list = useRef<HTMLUListElement>(null);
  const removing = useRef<string | null>(null);
  const linked = query.status === 'loaded' ? query.value.files.filter(file => !inText.includes(file.attachment.id)) : [];

  // The badge that held focus is gone.
  useEffect(() => {
    if (!removing.current || linked.some(file => file.attachment.id === removing.current)) return;
    removing.current = null;
    const next = list.current?.querySelector<HTMLElement>('button');
    if (next) next.focus();
    else onEmptied();
  });
  const remove = async (fileId: string) => {
    removing.current = fileId;
    try {
      await linkRepository.unlink({ type: 'note', id: noteId }, fileId);
    } catch {
      removing.current = null;
      showToast({ message: 'Couldn’t change links. Try again.', tone: 'error' });
    }
  };

  if (!linked.length) return null;
  return <ul ref={list} className={styles.row} aria-label="Linked files">
    {linked.map(file => <li key={file.attachment.id}>
      <FileBadge name={file.attachment.filename} file={file} onOpen={() => files.open(file)} onDownload={options => files.download(file, options)}
        onRemove={canEdit ? () => { void remove(file.attachment.id); } : undefined} />
    </li>)}
  </ul>;
}
