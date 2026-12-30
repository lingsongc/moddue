// What can be done with one item, from its menu, and with several selected ones, from the bar. An action that doesn't fit
// every selected item isn't offered.
import { downloadEntries, saveCopyLabel } from '../files/saveFileCopy';
import type { ListedItem } from './folderContents';

export type ItemAction = 'open' | 'download' | 'download-original' | 'save-to-drive' | 'link' | 'retry' | 'offline' | 'move' | 'cut' | 'copy' | 'rename' | 'delete';
export type ItemMenuEntry = { id: ItemAction; label: string; isDestructive?: boolean; isDisabled?: boolean; separatorBefore?: boolean };
export type ItemMenuOption = ItemMenuEntry | { id: 'organise'; label: string; children: ItemMenuEntry[] };
export type ItemMenuContext = {
  /** A Google account is connected. */
  linked: boolean;
  /** A save to or add from Google Drive is running. */
  copying: boolean;
  /** How an item is kept available offline: by its own mark, by a folder above it, or not. */
  offlineOf(item: ListedItem): 'own' | 'above' | null;
};
const organiseIds: readonly ItemAction[] = ['move', 'cut', 'copy', 'link'];

export function itemMenu(item: ListedItem, { linked, copying, offlineOf }: ItemMenuContext): ItemMenuOption[] {
  const offline = offlineOf(item);
  const offlineEntry: ItemMenuEntry[] = offline === 'above' ? [] : [{ id: 'offline', label: offline ? 'Remove offline access' : 'Make available offline' }];
  const saveToDrive = (label: string): ItemMenuEntry[] => linked ? [{ id: 'save-to-drive', label, isDisabled: copying }] : [];
  return groupItemActions([{ id: 'open', label: 'Open' },
    ...item.type === 'attachment' ? [...downloadEntries(item.file), ...saveToDrive('Save to Google Drive'),
      ...item.file.transfer.kind === 'failed' ? [{ id: 'retry' as const, label: 'Retry upload' }] : []] : [],
    { id: 'rename', label: 'Rename' }, { id: 'move', label: 'Move to…' }, { id: 'cut', label: 'Cut' }, { id: 'copy', label: 'Copy' },
    ...item.type === 'attachment' ? [{ id: 'link' as const, label: 'Link to…' }] : [],
    ...item.type === 'attachment' || item.type === 'folder' ? offlineEntry : [],
    ...item.type === 'folder' ? saveToDrive('Save folder to Google Drive') : [],
    { id: 'delete', label: 'Delete', isDestructive: true }]);
}

/** Groups dropdown actions while leaving the selection toolbar's actions directly available. */
export function groupItemActions(entries: ItemMenuEntry[]): ItemMenuOption[] {
  const children = organiseIds.flatMap(id => entries.filter(entry => entry.id === id));
  const main: ItemMenuOption[] = entries.filter(entry => !organiseIds.includes(entry.id) && entry.id !== 'delete');
  const offlineIndex = main.findIndex(entry => entry.id === 'offline');
  if (children.length) main.splice(offlineIndex < 0 ? main.length : offlineIndex, 0, { id: 'organise', label: 'Organise', children });
  return [...main, ...entries.filter(entry => entry.id === 'delete').map(entry => ({ ...entry, separatorBefore: true }))];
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
