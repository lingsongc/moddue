// Shared collection row for files and folders, with one open action and an optional menu.
import type { ReactNode } from 'react';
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
  return <GridListItem id={id} textValue={name} className={`${styles.row} ${rowStyles.surface} ${mode === 'grid' ? rowStyles.tile : ''}`} data-view={mode} onAction={onOpen}>
    <span className={styles.open}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <span className={styles.name}>{name}</span>
      <VisuallyHidden><Text slot="description">{description}</Text></VisuallyHidden>
      <span className={styles.meta} aria-hidden="true">{meta}</span>
    </span>
    <span className={styles.fileMenu}>{menu}</span>
  </GridListItem>;
}
