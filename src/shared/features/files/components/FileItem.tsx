// Shared collection row for files and folders, with one open action and an optional menu.
import { Fragment, type ReactNode } from 'react';
import { GridListItem, Text, VisuallyHidden } from 'react-aria-components';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './FileList.module.css';

type FileItemProps = {
  id: string;
  name: string;
  icon: ReactNode;
  description: string;
  meta: ReactNode;
  menu?: ReactNode;
  mode?: NotesDisplayMode;
  onOpen(): void;
};

export function FileItem({ id, name, icon, description, meta, menu, mode = 'list', onOpen }: FileItemProps) {
  return <GridListItem id={id} textValue={name} className={`${styles.row} ${mode === 'grid' ? `${rowStyles.surface} ${rowStyles.tile}` : rowStyles.listRow}`} data-view={mode} onAction={onOpen}>
    <span className={styles.open}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <span className={`${styles.name} ${mode === 'list' ? rowStyles.primaryText : ''}`}>{mode === 'grid' ? wrappedFilename(name) : name}</span>
      <VisuallyHidden><Text slot="description">{description}</Text></VisuallyHidden>
      <span className={styles.meta} aria-hidden="true">{meta}</span>
    </span>
    <span className={styles.fileMenu}>{menu}</span>
  </GridListItem>;
}

function wrappedFilename(name: string) {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && dot < name.length - 1 ? dot : name.length;
  const parts = name.slice(0, extension).split(/(?<=[ _.-])/u);
  return <>{parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 && <wbr />}</Fragment>)}
    {extension < name.length && <span className={styles.extension}>{name.slice(extension)}</span>}</>;
}
