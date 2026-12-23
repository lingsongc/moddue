// The bar shown while items are selected: how many, and what can be done with all of them. One Tab stop, with arrow keys
// between its buttons.
import type { ReactNode } from 'react';
import { Toolbar } from 'react-aria-components';
import { Bin, CircleArrowDown, CloudUpload, Copy, Download, FolderArrowRight, Scissors, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Tooltip } from '../../../components/Tooltip/Tooltip';
import type { ItemAction, ItemMenuEntry } from '../itemMenus';
import styles from './SelectionBar.module.css';

type SelectionBarProps = { count: number; actions: ItemMenuEntry[]; onAction(action: ItemAction): void; onClear(): void };
const icons: Partial<Record<ItemAction, ReactNode>> = { move: <FolderArrowRight />, cut: <Scissors />, copy: <Copy />, download: <Download />,
  'save-to-drive': <CloudUpload />, offline: <CircleArrowDown />, delete: <Bin /> };

export function SelectionBar({ count, actions, onAction, onClear }: SelectionBarProps) {
  return <Toolbar className={styles.bar} aria-label="Selected items">
    <Tooltip label="Clear"><Button className={styles.action} variant="plain" color="var(--on-primary)" iconOnly icon={<X />} aria-label="Clear" onPress={onClear} /></Tooltip>
    <span className={styles.count} role="status">{count} selected</span>
    {actions.map(({ id, label, isDisabled, isDestructive }) => <Tooltip key={id} label={label}>
      <Button className={styles.action} variant="plain" color={isDestructive ? 'var(--error)' : 'var(--on-primary)'} iconOnly icon={icons[id]} aria-label={label} isDisabled={isDisabled}
        onPress={() => onAction(id)} />
    </Tooltip>)}
  </Toolbar>;
}
