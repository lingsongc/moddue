// Grid/List icon tabs for Notes, with one active collection and optional file actions beside the switch.
import type { ReactNode } from 'react';
import { GridSquares, List } from '@keyline-icons/react';
import { Tabs } from '../../../components/Tabs/Tabs';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import styles from './NotesViewTabs.module.css';

type NotesViewTabsProps = {
  label: string;
  mode: NotesDisplayMode;
  onModeChange(mode: NotesDisplayMode): void;
  actions?: ReactNode;
  controls?: ReactNode;
  continuous?: boolean;
  children: ReactNode;
};

export function NotesViewTabs({ label, mode, onModeChange, actions, controls, continuous = false, children }: NotesViewTabsProps) {
  const content = <div className={styles.content} data-continuous={continuous || undefined}>{children}</div>;
  return <Tabs aria-label={label} iconOnly align={controls ? 'start' : 'end'} toolbarStart={controls} toolbarEnd={actions} selectedKey={mode}
    onSelectionChange={key => { if (key === 'grid' || key === 'list') onModeChange(key); }}
    items={[
      { id: 'grid', label: 'Grid', icon: <GridSquares />, children: mode === 'grid' ? content : null },
      { id: 'list', label: 'List', icon: <List />, children: mode === 'list' ? content : null },
    ]} />;
}
