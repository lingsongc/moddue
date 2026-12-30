// A linked file as a small badge that fits in a line of text: its icon and name, which open it, and a menu that also opens
// on a right-click. A file that was deleted or hasn't reached this device keeps its name and says so.
import { useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { MoreHorizontal } from '@keyline-icons/react';
import { FilePdf, Image } from '@keyline-icons/react/fill';
import { ContextMenu, type ActionMenuItem } from '../../../components/ActionMenu/ActionMenu';
import type { ListedFile } from '../data-access/attachmentRepository';
import { fileKind } from '../domain/attachment';
import { downloadEntries } from '../saveFileCopy';
import styles from './FileBadge.module.css';

/** Loading until the file's record has been read; missing when there is none, or it is deleted. */
export type FileState = ListedFile | 'loading' | 'missing';
type FileBadgeProps = {
  /** Shown while the file itself can't be read. */
  name: string;
  file: FileState;
  /** In a note's text, where the arrow keys reach the badge and Enter opens it. */
  isInText?: boolean;
  onOpen(): void;
  onDownload(options?: { original: boolean }): void;
  onRemove?(): void;
};

export function FileBadge({ name, file, isInText, onOpen, onDownload, onRemove }: FileBadgeProps) {
  const badge = useRef<HTMLSpanElement>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const known = typeof file === 'string' ? null : file;
  const label = known?.attachment.filename ?? (name || 'File');
  const items: ActionMenuItem[] = [
    ...known ? [{ id: 'open', label: 'Open' }, ...downloadEntries(known)] : [],
    ...onRemove ? [{ id: 'remove', label: 'Remove from note', isDestructive: true, separatorBefore: true }] : [],
  ];
  const showMenu = () => {
    const box = badge.current?.getBoundingClientRect();
    if (box) setMenuAt({ x: box.left, y: box.bottom + 4 });
  };
  return <span ref={badge} className={styles.badge} data-missing={file === 'missing' || undefined} data-file-controls contentEditable={false}
    onContextMenu={event => {
      if (!items.length) return;
      event.preventDefault();
      setMenuAt({ x: event.clientX, y: event.clientY });
    }}>
    <Button className={styles.name} excludeFromTabOrder={isInText} aria-label={file === 'missing' ? `${label}, file unavailable` : `Open ${label}`} onPress={onOpen}>
      {known && fileKind(known.attachment.mimeType) === 'image' ? <Image size={16} aria-hidden="true" /> : <FilePdf size={16} aria-hidden="true" />}
      <span className={styles.label}>{label}</span>
    </Button>
    {items.length > 0 && <Button className={styles.more} aria-label={`Actions for ${label}`} aria-haspopup="menu" aria-expanded={menuAt !== null} onPress={showMenu}>
      <MoreHorizontal size={16} aria-hidden="true" />
    </Button>}
    {menuAt && <ContextMenu at={menuAt} label={`Actions for ${label}`} items={items} onClose={() => setMenuAt(null)}
      onAction={action => { if (action === 'open') onOpen(); else if (action === 'download') onDownload(); else if (action === 'download-original') onDownload({ original: true }); else onRemove?.(); }} />}
  </span>;
}
