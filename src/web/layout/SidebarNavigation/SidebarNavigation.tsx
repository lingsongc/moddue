// Web view sidebar navigation that can collapse to icons, or stays collapsed in the narrow layout, with an optional status
// control at the bottom.
import { useState, type ReactNode, type Ref } from 'react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { PanelLeftClose, PanelLeftOpen, Plus } from '@keyline-icons/react';
import { Button } from '../../../shared/components/Button/Button';
import { Icon } from '../../../shared/components/Icon';
import { pages, type PageId } from '../../pages';
import styles from './SidebarNavigation.module.css';

type SidebarNavigationProps = {
  currentPage: PageId;
  onNavigate(page: PageId): void;
  onAddTask(): void;
  addTaskRef?: Ref<HTMLButtonElement>;
  alwaysCompressed?: boolean;
  renderStatus?(options: { compressed: boolean; className: string; tooltipClassName: string }): ReactNode;
};

export function SidebarNavigation({ currentPage, onNavigate, onAddTask, addTaskRef, alwaysCompressed, renderStatus }: SidebarNavigationProps) {
  const [userCompressed, setUserCompressed] = useState(false);
  const compressed = alwaysCompressed || userCompressed;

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
        {!alwaysCompressed && withTooltip('Expand sidebar', <Button variant="icon" iconSize={20} aria-label={compressed ? 'Expand sidebar' : 'Compress sidebar'}
          aria-expanded={!compressed} aria-controls="sidebar-navigation" expandTouchTarget className={styles.toggle}
          onPress={() => setUserCompressed(value => !value)}>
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
        {pages.map(({ id, title, icon }) => <div key={id} className={styles.item}>
          {withTooltip(title, <Button
            variant={compressed ? 'icon' : 'text'} iconSize={20} aria-label={title} aria-current={id === currentPage ? 'page' : undefined}
            icon={<Icon icon={icon} filled={id === currentPage} />}
            onPress={() => onNavigate(id)} expandTouchTarget className={styles.destination}>
            {!compressed && title}
          </Button>)}
        </div>)}
      </nav>
      {renderStatus && <div className={styles.status}>
        {renderStatus({ compressed, className: styles.destination, tooltipClassName: styles.tooltip })}
      </div>}
    </aside>
  );
}
