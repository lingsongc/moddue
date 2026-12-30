// A folder's or note's row in a file list: a folder's says how many notes and files are in it and whether it is available
// offline, a note's when it was last edited, with how it starts in a grid.
import { CircleArrowDown } from '@keyline-icons/react';
import { FileText, Folder } from '@keyline-icons/react/fill';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import { FileItem } from '../../files/components/FileItem';
import styles from '../../files/components/FileList.module.css';
import { itemKey, itemsLabel, nameOf, refOf, type ListedItem } from '../folderContents';
import type { ItemMenuOption } from '../itemMenus';
import type { Found } from './MarkedText';

type ItemRowProps = {
  item: Exclude<ListedItem, { type: 'attachment' }>;
  /** How many notes and files a folder holds. */
  count: number;
  /** How a note starts, shown in its tile. */
  preview?: string;
  availableOffline: boolean;
  menu: ItemMenuOption[];
  mode: NotesDisplayMode;
  isCut: boolean;
  found?: Found;
  onOpen(): void;
  onAction(id: string): void;
};
const editedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function ItemRow({ item, count, preview, availableOffline, menu, mode, isCut, found, onOpen, onAction }: ItemRowProps) {
  const name = nameOf(item);
  const Icon = item.type === 'folder' ? Folder : FileText;
  const detail = item.type === 'folder' ? itemsLabel(count) : `Edited ${editedDate.format(new Date(item.note.editedAt))}`;
  return <FileItem id={itemKey(refOf(item))} name={name} kind={item.type} mode={mode} isCut={isCut} found={found} onOpen={onOpen} icon={preview ? <span className={styles.preview}><span>{preview}</span></span> : <Icon size={20} />}
    description={[detail, availableOffline && 'Available offline'].filter(Boolean).join(' · ')}
    meta={<><span className={item.type === 'folder' ? styles.size : styles.added}>{detail}</span>
      {availableOffline && <span className={styles.offline} role="img" aria-label="Available offline"><CircleArrowDown size={14} aria-hidden="true" /></span>}</>}
    menu={<ActionMenu triggerLabel={`Actions for ${name}`} triggerStyle="plain" triggerSize={mode === 'grid' ? 'small' : 'default'} items={menu} onAction={onAction} />} />;
}
