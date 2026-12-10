// Web view sidebar navigation that can collapse to icons, with the theme toggle and an optional status control at the bottom. In the narrow
// layout it stays collapsed and its menu button opens the full sidebar over the page.
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Dialog, Modal, ModalOverlay, Tooltip, TooltipTrigger, VisuallyHidden } from 'react-aria-components';
import { Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun } from '@keyline-icons/react';
import { Button } from '../../../shared/components/Button/Button';
import { setTheme, useTheme } from '../../../shared/shell/themePreference';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const compressed = alwaysCompressed || userCompressed;

  useEffect(() => setMenuOpen(false), [currentPage, alwaysCompressed]);

  const headerAction = alwaysCompressed
    ? <Button variant="icon" iconSize={20} aria-label="Open menu" aria-haspopup="dialog" aria-expanded={menuOpen}
      expandTouchTarget className={styles.toggle} onPress={() => setMenuOpen(true)}>
      <PanelLeftOpen size={16} />
    </Button>
    : <Button variant="icon" iconSize={20} aria-label={compressed ? 'Expand sidebar' : 'Compress sidebar'}
      expandTouchTarget className={styles.toggle}
      onPress={() => setUserCompressed(value => !value)}>
      {compressed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
    </Button>;

  return (
    <>
      <aside className={styles.sidebar} data-compressed={compressed} aria-label="Sidebar">
        <SidebarContent compressed={compressed} navigationId="sidebar-navigation" headerAction={headerAction}
          headerActionLabel={alwaysCompressed ? 'Open menu' : 'Expand sidebar'} currentPage={currentPage}
          onNavigate={onNavigate} onAddTask={onAddTask} addTaskRef={addTaskRef} renderStatus={renderStatus} />
      </aside>
      <ModalOverlay isOpen={menuOpen && Boolean(alwaysCompressed)} onOpenChange={setMenuOpen} isDismissable className={styles.menuOverlay}>
        <Modal className={styles.menu}>
          <Dialog aria-label="Menu" className={`${styles.sidebar} ${styles.menuPanel}`}>
            <SidebarContent compressed={false} navigationId="sidebar-menu-navigation" currentPage={currentPage}
              headerAction={<Button variant="icon" iconSize={20} aria-label="Close menu" expandTouchTarget className={styles.toggle}
                onPress={() => setMenuOpen(false)}><PanelLeftClose size={16} /></Button>}
              onNavigate={page => { setMenuOpen(false); onNavigate(page); }}
              onAddTask={() => { setMenuOpen(false); onAddTask(); }} renderStatus={renderStatus} />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}

type SidebarContentProps = Omit<SidebarNavigationProps, 'alwaysCompressed'> & {
  compressed: boolean;
  navigationId: string;
  headerAction: ReactNode;
  headerActionLabel?: string;
};

// The sidebar's header, Add task, destinations and status, shared by the sidebar and its overlay menu.
function SidebarContent({ compressed, navigationId, headerAction, headerActionLabel = '', currentPage, onNavigate, onAddTask, addTaskRef, renderStatus }: SidebarContentProps) {
  const theme = useTheme();
  const nextTheme = theme === 'dark' ? 'Light mode' : 'Dark mode';

  function withTooltip(label: string, button: ReactNode) {
    return <TooltipTrigger delay={350} isDisabled={!compressed}>
      {button}
      <Tooltip placement="right" offset={12} className={styles.tooltip}>{label}</Tooltip>
    </TooltipTrigger>;
  }

  return <>
    <header className={styles.header}>
      <span className={styles.logo}>{compressed ? <><span aria-hidden="true">M</span><VisuallyHidden elementType="span">Moddue</VisuallyHidden></> : 'Moddue'}</span>
      {withTooltip(headerActionLabel, headerAction)}
    </header>
    <div className={styles.actions}>
      {withTooltip('Add task', <Button variant={compressed ? 'icon' : 'primary'} iconSize={20}
        ref={addTaskRef} aria-label="Add task" icon={<Plus size={16} />} expandTouchTarget className={styles.action} onPress={onAddTask}>
        {!compressed && 'Add task'}
      </Button>)}
    </div>
    <nav id={navigationId} className={styles.navigation} aria-label="Main navigation">
      {pages.filter(page => page.inSidebar !== false).map(({ id, title, icon: Outline, filledIcon: Filled = Outline }) => <div key={id} className={styles.item}>
        {withTooltip(title, <Button
          variant={compressed ? 'icon' : 'text'} iconSize={20} aria-label={title} aria-current={id === currentPage ? 'page' : undefined}
          icon={id === currentPage ? <Filled size={16} /> : <Outline size={16} />}
          onPress={() => onNavigate(id)} expandTouchTarget className={styles.destination}>
          {!compressed && title}
        </Button>)}
      </div>)}
    </nav>
    <div className={styles.status}>
      {withTooltip(nextTheme, <Button variant={compressed ? 'icon' : 'text'} iconSize={20} aria-label={`Switch to ${nextTheme.toLowerCase()}`}
        icon={theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} expandTouchTarget className={styles.destination}
        onPress={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {!compressed && nextTheme}
      </Button>)}
      {renderStatus?.({ compressed, className: styles.destination, tooltipClassName: styles.tooltip })}
    </div>
  </>;
}
