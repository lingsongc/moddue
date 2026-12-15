// App view navigation rail for the wide app layout: Add task at the top, then the main destinations and sync status at the bottom.
import type { ReactNode } from 'react';
import { pages, type PageId } from '../../pages';
import { AddTaskButton, NavigationDestination } from '../NavigationParts/NavigationParts';
import styles from './NavigationRail.module.css';

type NavigationRailProps = {
  syncStatus: ReactNode;
  currentPage: PageId | null;
  onNavigate: (page: PageId) => void;
  onAddTask: () => void;
  onCancelTask?: () => void;
};

export function NavigationRail({ currentPage, onNavigate, onAddTask, onCancelTask, syncStatus }: NavigationRailProps) {
  return (
    <nav className={styles.rail} aria-label="Main navigation">
      <AddTaskButton className={styles.addTask} cancelling={Boolean(onCancelTask)} onPress={onCancelTask ?? onAddTask} />
      <div className={styles.items}>
        {pages.filter(page => page.inNavigation).map(({ id, title, shortTitle = title, icon, filledIcon }) =>
          <NavigationDestination key={id} label={shortTitle} icon={icon} filledIcon={filledIcon} current={id === currentPage}
            className={styles.destination} onPress={() => onNavigate(id)} />)}
      </div>
      <div className={styles.syncStatus}>{syncStatus}</div>
    </nav>
  );
}
