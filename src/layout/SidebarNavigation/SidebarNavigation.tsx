import { useState, type ReactNode, type Ref } from 'react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { PanelLeftClose, PanelLeftOpen, Plus } from '@keyline-icons/react';
import { Button } from '../../components/Button/Button';
import { Icon, type CustomIcon } from '../../components/Icon';
import styles from './SidebarNavigation.module.css';

type SidebarNavigationProps = { onAddTask(): void; onHome(): void; addTaskRef?: Ref<HTMLButtonElement> };

const destinations: { label: string; icon: CustomIcon }[] = [
  { label: 'Home', icon: 'home' },
  { label: 'Calendar', icon: 'calendar' },
  { label: 'Notes', icon: 'notebook' },
  { label: 'More apps', icon: 'grid-squares' },
];

export function SidebarNavigation({ onAddTask, onHome, addTaskRef }: SidebarNavigationProps) {
  const [compressed, setCompressed] = useState(false);

  function withTooltip(label: string, button: ReactNode) {
    return <TooltipTrigger delay={350} isDisabled={!compressed}>
      {button}
      <Tooltip placement="right" offset={12} className={styles.tooltip}>{label}</Tooltip>
    </TooltipTrigger>;
  }

  return (
    <aside className={styles.sidebar} data-compressed={compressed} aria-label="Sidebar">
      <header className={styles.header}>
        <span className={styles.logo} aria-label="Moddue">{compressed ? 'M' : 'Moddue'}</span>
        {withTooltip('Expand sidebar', <Button variant="icon" iconSize={20} aria-label={compressed ? 'Expand sidebar' : 'Compress sidebar'}
          aria-expanded={!compressed} aria-controls="sidebar-navigation" expandTouchTarget className={styles.toggle}
          onPress={() => setCompressed(value => !value)}>
          <Icon icon={compressed ? PanelLeftOpen : PanelLeftClose} />
        </Button>)}
      </header>
      <div className={styles.actions}>
        {withTooltip('Add task', <Button variant={compressed ? 'icon' : 'primary'} iconSize={20}
          ref={addTaskRef} aria-label="Add task" icon={<Icon icon={Plus} />} expandTouchTarget className={styles.action} onPress={onAddTask}>
          {!compressed && 'Add task'}
        </Button>)}
      </div>
      <nav id="sidebar-navigation" className={styles.navigation} aria-label="Main navigation">
        {destinations.map(({ label, icon }, index) => <div key={label} className={styles.item}>
          {withTooltip(index === 0 ? label : `${label} — coming soon`, <Button
            variant={compressed ? 'icon' : 'text'} iconSize={20} aria-label={label} aria-current={index === 0 ? 'page' : undefined}
            aria-disabled={index !== 0 || undefined} icon={<Icon icon={icon} filled={index === 0} />}
            onPress={index === 0 ? onHome : undefined} expandTouchTarget className={styles.destination}>
            {!compressed && label}
          </Button>)}
        </div>)}
      </nav>
    </aside>
  );
}
