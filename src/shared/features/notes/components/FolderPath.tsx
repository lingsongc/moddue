// The links above a folder's title: Notes, its module and the folders it is in. Items can be dropped on all but Notes.
import type { MouseEvent } from 'react';
import { go, pathFor, placePath } from '../../../shell/navigation';
import type { Placement } from '../../../sync/placement';
import type { NamedPlace } from '../itemCommands';
import { useItemDropTarget } from '../useItemDragging';
import styles from './FolderPath.module.css';

type FolderPathProps = { places: NamedPlace[]; placement: Placement | null };

export function FolderPath({ places, placement }: FolderPathProps) {
  return <nav aria-label="Folder path">
    <ol className={styles.path}>
      <li><a className={styles.link} href={pathFor('notes')} onClick={event => follow(event, pathFor('notes'))}>Notes</a></li>
      {places.map(to => <li key={to.place.folderId ?? to.place.moduleId ?? 'general'}><PlaceLink to={to} placement={placement} /></li>)}
    </ol>
  </nav>;
}

function PlaceLink({ to, placement }: { to: NamedPlace; placement: Placement | null }) {
  const { ref, dropProps, isDropTarget } = useItemDropTarget(to, placement);
  const path = placePath(to.place);
  return <a {...dropProps} ref={ref} className={styles.link} data-drop-target={isDropTarget || undefined} href={path} onClick={event => follow(event, path)}>{to.name}</a>;
}

// Opens the page here; a modified click keeps the browser's own behaviour, such as a new tab.
function follow(event: MouseEvent, path: string): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(path);
}
