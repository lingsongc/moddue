// What can be done with one item, from its menu, and with several selected ones, from the bar. An action that doesn't fit
// every selected item isn't offered.
import { saveCopyLabel } from '../files/saveFileCopy';
import type { ListedItem } from './folderContents';

export type ItemAction = 'open' | 'download' | 'save-to-drive' | 'link' | 'retry' | 'offline' | 'move' | 'cut' | 'copy' | 'rename' | 'delete';
export type ItemMenuEntry = { id: ItemAction; label: string; isDestructive?: boolean; isDisabled?: boolean };
export type ItemMenuContext = {
  /** A Google account is connected. */
  linked: boolean;
  /** A save to or add from Google Drive is running. */
  copying: boolean;
  /** How an item is kept available offline: by its own mark, by a folder above it, or not. */
  offlineOf(item: ListedItem): 'own' | 'above' | null;
};

export function itemMenu(item: ListedItem, { linked, copying, offlineOf }: ItemMenuContext): ItemMenuEntry[] {
  const offline = offlineOf(item);
  const offlineEntry: ItemMenuEntry[] = offline === 'above' ? [] : [{ id: 'offline', label: offline ? 'Remove offline access' : 'Make available offline' }];
  const saveToDrive = (label: string): ItemMenuEntry[] => linked ? [{ id: 'save-to-drive', label, isDisabled: copying }] : [];
  const place: ItemMenuEntry[] = [{ id: 'move', label: 'Move to…' }, { id: 'cut', label: 'Cut' }, { id: 'copy', label: 'Copy' }, { id: 'rename', label: 'Rename' }];
  return [{ id: 'open', label: 'Open' },
    ...item.type === 'attachment' ? [{ id: 'download' as const, label: saveCopyLabel }, ...saveToDrive('Save to Google Drive'), { id: 'link' as const, label: 'Link to…' },
      ...item.file.transfer.kind === 'failed' ? [{ id: 'retry' as const, label: 'Retry upload' }] : [], ...offlineEntry] : [],
    ...item.type === 'folder' ? [...offlineEntry, ...saveToDrive('Save folder to Google Drive')] : [],
    ...place, { id: 'delete', label: 'Delete', isDestructive: true }];
}

export function selectionMenu(items: readonly ListedItem[], context: ItemMenuContext): ItemMenuEntry[] {
  const allFiles = items.every(item => item.type === 'attachment');
  const offline = items.some(item => item.type === 'note') ? [] : items.map(context.offlineOf);
  return [{ id: 'move', label: 'Move to…' }, { id: 'cut', label: 'Cut' }, { id: 'copy', label: 'Copy' },
    ...allFiles ? [{ id: 'download' as const, label: saveCopyLabel },
      ...context.linked ? [{ id: 'save-to-drive' as const, label: 'Save to Google Drive', isDisabled: context.copying }] : []] : [],
    ...!offline.length || offline.includes('above') ? []
      : [{ id: 'offline' as const, label: offline.every(state => state === 'own') ? 'Remove offline access' : 'Make available offline' }],
    { id: 'delete', label: 'Delete', isDestructive: true }];
}
