// App view bottom navigation bar with the centre Add task button.
import { useLayoutEffect, useRef, useState } from 'react';
import { pages, type PageId } from '../../pages';
import { AddTaskButton, NavigationDestination } from '../NavigationParts/NavigationParts';
import styles from './BottomNavigation.module.css';

type BottomNavigationProps = {
  currentPage: PageId | null;
  onNavigate: (page: PageId) => void;
  onAddTask: () => void;
  onCancelTask?: () => void;
};

export function BottomNavigation({ currentPage, onNavigate, onAddTask, onCancelTask }: BottomNavigationProps) {
  const bar = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <nav ref={bar} className={styles.bar} aria-label="Main navigation">
      {width > 0 && <svg className={styles.surface} viewBox={`0 0 ${width} 64`} aria-hidden="true">
        <path d={surfacePath(width)} />
      </svg>}
      <div className={styles.items}>
        {pages.filter(page => page.inNavigation).map(({ id, title, shortTitle = title, icon, filledIcon }, index) =>
          <NavigationDestination key={id} label={shortTitle} icon={icon} filledIcon={filledIcon} current={id === currentPage}
            className={styles.destination} onPress={() => onNavigate(id)} style={{ gridColumn: index < 2 ? index + 1 : index + 2 }} />)}
        <AddTaskButton className={styles.addTask} cancelling={Boolean(onCancelTask)} onPress={onCancelTask ?? onAddTask} />
      </div>
    </nav>
  );
}

// Draws the bar with a cutout 8px outside the rotated 52px button, joined to the top edge by 4px curves.
function surfacePath(width: number) {
  const center = width / 2;
  const radius = 27.5;
  const fillet = 4;
  const cornerCenter = (34 - radius) * Math.SQRT2;
  const centersX = Math.sqrt((radius + fillet) ** 2 - fillet ** 2);
  const mouth = cornerCenter + centersX;
  const touchX = cornerCenter + centersX * radius / (radius + fillet);
  const touchY = fillet * radius / (radius + fillet);
  const short = radius * Math.SQRT1_2;
  const long = 34 * Math.SQRT2 - short;
  return `M0 64V24Q0 0 24 0H${center-mouth}A4 4 0 0 1 ${center-touchX} ${touchY}A27.5 27.5 0 0 0 ${center-long} ${short}L${center-short} ${long}A27.5 27.5 0 0 0 ${center+short} ${long}L${center+long} ${short}A27.5 27.5 0 0 0 ${center+touchX} ${touchY}A4 4 0 0 1 ${center+mouth} 0H${width-24}Q${width} 0 ${width} 24V64Z`;
}
