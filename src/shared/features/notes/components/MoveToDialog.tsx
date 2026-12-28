// Move to…: General, the open Handbook's modules and their folders, indented, leaving out places the items can't go. Where
// they are now is shown but can't be chosen. Choosing one moves them. For places not on screen, and for anyone who can't drag.
import { Folder } from '@keyline-icons/react/fill';
import { ListBox, ListBoxItem } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import type { Place } from '../../../sync/placement';
import { moduleColourValue } from '../../timetable/timetableDraft';
import { folderContents, shownItems, type ItemRef } from '../folderContents';
import type { NamedPlace } from '../itemCommands';
import { moveProblem } from '../moveItems';
import type { NotesLibrary } from '../useNotes';
import styles from './MoveToDialog.module.css';

type MoveToDialogProps = { presentation: Presentation; items: readonly ItemRef[]; /** Null when they are in different folders. */ from: Place | null; library: NotesLibrary; onMove(to: NamedPlace): void; onClose(): void };
type Choice = NamedPlace & { id: string; depth: number; path: string; colour: string | undefined; isHere: boolean };

export function MoveToDialog({ presentation, items, from, library, onMove, onClose }: MoveToDialogProps) {
  const choices = moveChoices(items, from, library);
  return <DialogOrSheet presentation={presentation} title="Move to" isOpen onOpenChange={open => { if (!open) onClose(); }}
    footer={<Button variant="plain" onPress={onClose}>Cancel</Button>}>
    <ListBox className={styles.list} aria-label="Folders" autoFocus items={choices}
      disabledKeys={choices.filter(choice => choice.isHere).map(choice => choice.id)}
      onAction={key => { const choice = choices.find(item => item.id === key); if (choice) onMove(choice); }}>
      {choice => <ListBoxItem className={styles.choice} textValue={choice.path} aria-label={choice.path} style={{ paddingInlineStart: 12 + choice.depth * 24 }}>
        <Folder size={20} color={choice.colour ?? 'var(--text-secondary)'} aria-hidden="true" />
        <span>{choice.name}{choice.isHere && ' (here now)'}</span>
      </ListBoxItem>}
    </ListBox>
  </DialogOrSheet>;
}

/** Every place the items may go, and where they already are. */
export function moveChoices(items: readonly ItemRef[], from: Place | null, library: NotesLibrary): Choice[] {
  const { placement, modules } = library;
  const choices: Choice[] = [];
  const add = (place: Place, name: string, above: string, depth: number, colour?: string) => {
    const path = above ? `${above}, ${name}` : name;
    const isHere = from !== null && place.moduleId === from.moduleId && placement.folderOf(place) === placement.folderOf(from);
    if (isHere || !moveProblem(items, place, placement)) choices.push({ id: `${place.moduleId ?? ''}/${place.folderId ?? ''}`, place, name, path, depth, colour, isHere });
    const inside = { ...folderContents(place, library), notes: [], files: [] };
    for (const item of shownItems(inside, { query: '', kinds: [] })) {
      if (item.type === 'folder') add({ moduleId: place.moduleId, folderId: item.folder.id }, item.folder.name, path, depth + 1);
    }
  };
  add({ moduleId: null }, 'General', '', 0);
  for (const module of modules) add({ moduleId: module.id }, [module.code, module.name].filter(Boolean).join(' '), '', 0, moduleColourValue(module.colour));
  return choices;
}
