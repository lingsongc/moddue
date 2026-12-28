// Shared collection row for files, notes and folders, with one open action and an optional menu.
import { Fragment, type ReactNode } from 'react';
import { Button, GridListItem, Text, VisuallyHidden } from 'react-aria-components';
import { Move } from '@keyline-icons/react';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import { MarkedText, foundLabel, type Found } from '../../notes/components/MarkedText';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './FileList.module.css';

type FileItemProps = {
  id: string;
  name: string;
  /** What a folder or note is, for screen readers; a file's name already says. */
  kind?: 'folder' | 'note';
  icon: ReactNode;
  description: string;
  meta: ReactNode;
  menu?: ReactNode;
  mode?: NotesDisplayMode;
  /** Cut, and faded until it is pasted. */
  isCut?: boolean;
  /** What a search found; results are only shown as a list. */
  found?: Found;
  onOpen(): void;
};

export function FileItem({ id, name, kind, icon, description, meta, menu, mode = 'list', isCut, found, onOpen }: FileItemProps) {
  const spoken = [kind && { folder: 'Folder', note: 'Note' }[kind], description, found && foundLabel(found), isCut && 'Cut'].filter(Boolean).join(' · ');
  return <GridListItem id={id} textValue={name} className={`${styles.row} ${mode === 'grid' ? `${rowStyles.surface} ${rowStyles.tile}` : rowStyles.listRow}`} data-view={mode}
    data-result={found ? true : undefined} data-cut={isCut || undefined} onAction={onOpen}>
    {({ allowsDragging }) => <>
      {allowsDragging && <Button slot="drag" className={styles.dragButton}><Move size={16} aria-hidden="true" /></Button>}
      <span className={styles.open}>
        <span className={styles.icon} aria-hidden="true">{icon}</span>
        <span className={`${styles.name} ${mode === 'list' ? rowStyles.primaryText : ''}`}>{found ? <MarkedText parts={found.name} /> : mode === 'grid' ? wrappedFilename(name) : name}</span>
        <VisuallyHidden><Text slot="description">{spoken}</Text></VisuallyHidden>
        <span className={styles.meta} aria-hidden="true">{found?.location && `${found.location} · `}{meta}</span>
        {found?.excerpt && <span className={styles.excerpt} aria-hidden="true"><MarkedText parts={found.excerpt} /></span>}
      </span>
      <span className={styles.fileMenu}>{menu}</span>
    </>}
  </GridListItem>;
}

function wrappedFilename(name: string) {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && dot < name.length - 1 ? dot : name.length;
  const parts = name.slice(0, extension).split(/(?<=[ _.-])/u);
  return <>{parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 && <wbr />}</Fragment>)}
    {extension < name.length && <span className={styles.extension}>{name.slice(extension)}</span>}</>;
}
