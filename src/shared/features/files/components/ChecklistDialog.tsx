// A searchable list of choices in a web dialog or app bottom sheet, built on React Aria's Autocomplete and a ListBox that
// allows several. Selecting or unselecting a choice saves at once, so it closes with Done. Link to…, Add files and a note's
// Insert use it.
import type { ReactNode } from 'react';
import { Autocomplete, ListBox, ListBoxItem, useFilter, type Selection } from 'react-aria-components';
import { Check } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { SearchBar } from '../../../components/Fields/SearchBar';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ChecklistItem } from '../fileLinks';
import styles from './ChecklistDialog.module.css';

type ChecklistDialogProps = {
  presentation: Presentation;
  title: string;
  searchLabel: string;
  items: ChecklistItem[];
  checked: ReadonlySet<string>;
  emptyText: string;
  noMatchText: string;
  problem: string | null;
  /** More actions at the start of the footer, such as New file. */
  footerStart?: ReactNode;
  /** Another way to add, shown before the list. */
  above?: ReactNode;
  closeLabel?: string;
  /** Choosing one closes the dialog, so there is nothing to tick. */
  picksOne?: boolean;
  onToggle(id: string, on: boolean): void;
  onClose(): void;
};

export function ChecklistDialog({ presentation, title, searchLabel, items, checked, emptyText, noMatchText, problem, footerStart, above, closeLabel = 'Done', picksOne = false, onToggle, onClose }: ChecklistDialogProps) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const change = (next: Selection) => {
    const chosen = next === 'all' ? new Set(items.map(item => item.id)) : new Set([...next].map(String));
    for (const [id, on] of selectionChanges(checked, chosen)) onToggle(id, on);
  };
  return <DialogOrSheet presentation={presentation} title={title} isOpen onOpenChange={open => { if (!open) onClose(); }}
    footer={<div className={styles.footer}>{footerStart}<Button onPress={onClose}>{closeLabel}</Button></div>}>
    <div className={styles.body}>
      {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      {above}
      {items.length === 0 ? <p className={styles.empty}>{emptyText}</p> : <Autocomplete filter={contains}>
        <SearchBar placeholder={searchLabel} />
        <ListBox className={styles.list} aria-label={title} items={items} selectionMode="multiple" selectedKeys={checked}
          onSelectionChange={change} renderEmptyState={() => <p className={styles.empty}>{noMatchText}</p>}>
          {item => <ListBoxItem className={styles.option} textValue={`${item.label} ${item.detail}`}>
            {({ isSelected }) => <>
              {!picksOne && <span className={styles.box} data-checked={isSelected || undefined} aria-hidden="true">{isSelected && <Check size={16} />}</span>}
              <span className={styles.text}>
                <span className={styles.label}>{item.label}</span>
                <span className={styles.detail}>{item.detail}</span>
              </span>
            </>}
          </ListBoxItem>}
        </ListBox>
      </Autocomplete>}
    </div>
  </DialogOrSheet>;
}

/** The choices whose selection differs between two sets, each with whether it is now selected. */
export function selectionChanges(previous: ReadonlySet<string>, next: ReadonlySet<string>): [string, boolean][] {
  return [...[...previous].filter(id => !next.has(id)).map(id => [id, false] as [string, boolean]),
    ...[...next].filter(id => !previous.has(id)).map(id => [id, true] as [string, boolean])];
}
