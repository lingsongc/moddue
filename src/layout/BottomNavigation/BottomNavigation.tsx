import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { IconApps, IconCalendar, IconCheck, IconHome, IconNotebook, IconPlus } from '@tabler/icons-react';
import { Icon } from '../../components/Icon';
import styles from './BottomNavigation.module.css';

type BottomNavigationProps = { onAddTask: () => void; taskFormId?: string };

const destinations = [
  { label: 'Home', icon: IconHome },
  { label: 'Calendar', icon: IconCalendar },
  { label: 'Notes', icon: IconNotebook },
  { label: 'More', icon: IconApps },
];

export function BottomNavigation({ onAddTask, taskFormId }: BottomNavigationProps) {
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
        {destinations.map(({ label, icon }, index) => <Button key={label} isDisabled
          className={styles.destination} style={{ gridColumn: index < 2 ? index + 1 : index + 2 }}>
          <Icon icon={icon} size={24} aria-hidden="true" />
          <span>{label}</span>
        </Button>)}
        <Button className={styles.addTask} aria-label={taskFormId ? 'Accept task' : 'Add task'}
          type={taskFormId ? 'submit' : 'button'} form={taskFormId}
          onPress={taskFormId ? undefined : onAddTask}>
          <span><Icon icon={taskFormId ? IconCheck : IconPlus} size={24} aria-hidden="true" /></span>
        </Button>
      </div>
    </nav>
  );
}

function surfacePath(width: number) {
  const center = width / 2;
  // An 8px offset of the 52px rounded diamond preserves clearance around it.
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
