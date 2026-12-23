// Notes browsing controls, with search and adding before the Grid/List switch and filters beneath them.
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
  filters?: ReactNode;
  continuous?: boolean;
  children: ReactNode;
};

export function NotesViewTabs({ label, mode, onModeChange, actions, controls, filters, continuous = false, children }: NotesViewTabsProps) {
  const content = <div className={styles.content} data-continuous={continuous || undefined}>{children}</div>;
  return <Tabs aria-label={label} iconOnly align="end" toolbarStart={<>{controls}{actions}</>} toolbarBottom={filters} selectedKey={mode}
    onSelectionChange={key => { if (key === 'grid' || key === 'list') onModeChange(key); }}
    items={[
      { id: 'grid', label: 'Grid', icon: <GridSquares />, children: mode === 'grid' ? content : null },
      { id: 'list', label: 'List', icon: <List />, children: mode === 'list' ? content : null },
    ]} />;
}
