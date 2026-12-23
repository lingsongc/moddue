// Moving, pasting and deleting chosen items from the press to the message at the end, with Undo. The messages are toasts,
// because the items may have left the page by then.
import { showToast } from '../../components/Toast/toastQueue';
import { ModuleDeletedError, RecordDeletedError } from '../../sync/liveRecords';
import { FolderDeletedError, type Place } from '../../sync/placement';
import { itemMover } from './data-access/noteStore';
import { itemsLabel, type ItemRef } from './folderContents';
import { itemClipboard } from './itemClipboard';
import { PlaceRefusedError, type UndoableChange } from './moveItems';

export type NamedPlace = { place: Place; name: string };

/** name is the item's when only one is chosen. */
export async function moveItems(items: readonly ItemRef[], name: string | null, to: NamedPlace): Promise<boolean> {
  return change(() => itemMover.move(items, to.place), `${label(items, name)} moved to ${to.name}.`, 'Undo', 'Couldn’t move these items. Try again.');
}

export async function removeItems(items: readonly ItemRef[], name: string | null): Promise<boolean> {
  return change(() => itemMover.remove(items), `${label(items, name)} moved to bin.`, 'Restore', 'Couldn’t delete these items. Try again.');
}

/** Pastes what was cut or copied in this tab. Cut items can be pasted once. */
export async function pasteItems(to: NamedPlace): Promise<boolean> {
  const held = itemClipboard.get();
  if (!held) return false;
  const { mode, items } = held;
  const done = await change(() => mode === 'cut' ? itemMover.move(items, to.place) : itemMover.copy(items, to.place),
    `${itemsLabel(items.length)} ${mode === 'cut' ? 'moved' : 'copied'} to ${to.name}.`, 'Undo', 'Couldn’t paste these items. Try again.');
  if (done && mode === 'cut' && itemClipboard.get() === held) itemClipboard.clear();
  return done;
}

/** Also puts the names on the system clipboard, so whichever was copied last is what gets pasted. */
export function holdItems(mode: 'cut' | 'copy', items: readonly ItemRef[], names: readonly string[]): void {
  itemClipboard.set(mode, items);
  void navigator.clipboard?.writeText(names.join('\n')).catch(() => {});
}

const label = (items: readonly ItemRef[], name: string | null) => name ?? itemsLabel(items.length);

async function change(work: () => Promise<UndoableChange>, message: string, undoLabel: string, failure: string): Promise<boolean> {
  try {
    const { undo } = await work();
    showToast({ message, action: { label: undoLabel, onPress: () => {
      undo().catch(error => showToast({ message: problemOf(error, `Couldn’t ${undoLabel.toLowerCase()} this. Try again.`, 'Couldn’t undo this, because the folder was deleted.'), tone: 'error' }));
    } } });
    return true;
  } catch (error) {
    showToast({ message: problemOf(error, failure, 'That folder was deleted, so nothing was changed.'), tone: 'error' });
    return false;
  }
}

function problemOf(error: unknown, otherwise: string, placeDeleted: string): string {
  if (error instanceof PlaceRefusedError) return error.message;
  if (error instanceof ModuleDeletedError || error instanceof FolderDeletedError) return placeDeleted;
  return error instanceof RecordDeletedError ? 'Some of these items were deleted, so nothing was changed.' : otherwise;
}
