// Web view sidebar navigation that can collapse to icons, with an optional status control at the bottom. In the narrow
// layout it stays collapsed and its menu button opens the full sidebar over the page.
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Dialog, Modal, ModalOverlay, VisuallyHidden } from 'react-aria-components';
import { PanelLeftClose, PanelLeftOpen, Plus } from '@keyline-icons/react';
import { Button } from '../../../shared/components/Button/Button';
import { Tooltip } from '../../../shared/components/Tooltip/Tooltip';
import { pages, type PageId } from '../../pages';
import { useAcademicTerminology } from '../../../shared/features/handbooks/academicTerminology';
import styles from './SidebarNavigation.module.css';

type SidebarNavigationProps = {
  currentPage: PageId;
  onNavigate(page: PageId): void;
  onAddTask(): void;
  addTaskRef?: Ref<HTMLButtonElement>;
  alwaysCompressed?: boolean;
  // `compressed` follows the sidebar's width at once; `labelsHidden` waits until it has finished shrinking.
  renderStatus?(options: { compressed: boolean; labelsHidden: boolean; className: string }): ReactNode;
};

export function SidebarNavigation({ currentPage, onNavigate, onAddTask, addTaskRef, alwaysCompressed, renderStatus }: SidebarNavigationProps) {
  const [userCompressed, setUserCompressed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const compressed = alwaysCompressed || userCompressed;
  // Labels stay while the sidebar shrinks, so the text is cut off by the narrowing edge instead of vanishing first.
  const [labelsHidden, setLabelsHidden] = useState(compressed);
  useEffect(() => {
    if (!compressed) { setLabelsHidden(false); return; }
    const timer = setTimeout(() => setLabelsHidden(true), 200);
    return () => clearTimeout(timer);
  }, [compressed]);

  useEffect(() => setMenuOpen(false), [currentPage, alwaysCompressed]);

  const headerAction = alwaysCompressed
    ? <Button iconOnly iconSize={20} aria-label="Open menu" aria-haspopup="dialog" aria-expanded={menuOpen}
      expandTouchTarget className={styles.toggle} onPress={() => setMenuOpen(true)}>
      <PanelLeftOpen size={16} />
    </Button>
    : <Button iconOnly iconSize={20} aria-label={compressed ? 'Expand sidebar' : 'Compress sidebar'}
      expandTouchTarget className={styles.toggle}
      onPress={() => setUserCompressed(value => !value)}>
      {compressed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
    </Button>;

  return (
    <>
      <aside className={styles.sidebar} data-compressed={compressed} aria-label="Sidebar">
        <SidebarContent compressed={compressed} labelsHidden={labelsHidden} navigationId="sidebar-navigation" headerAction={headerAction}
          headerActionLabel={alwaysCompressed ? 'Open menu' : 'Expand sidebar'} currentPage={currentPage}
          onNavigate={onNavigate} onAddTask={onAddTask} addTaskRef={addTaskRef} renderStatus={renderStatus} />
      </aside>
      <ModalOverlay isOpen={menuOpen && Boolean(alwaysCompressed)} onOpenChange={setMenuOpen} isDismissable className={styles.menuOverlay}>
        <Modal className={styles.menu}>
          <Dialog aria-label="Menu" className={`${styles.sidebar} ${styles.menuPanel}`}>
            <SidebarContent compressed={false} labelsHidden={false} navigationId="sidebar-menu-navigation" currentPage={currentPage}
              headerAction={<Button iconOnly iconSize={20} aria-label="Close menu" expandTouchTarget className={styles.toggle}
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
  labelsHidden: boolean;
  navigationId: string;
  headerAction: ReactNode;
  headerActionLabel?: string;
};

// The sidebar's header, Add task, destinations and status, shared by the sidebar and its overlay menu.
function SidebarContent({ compressed, labelsHidden, navigationId, headerAction, headerActionLabel = '', currentPage, onNavigate, onAddTask, addTaskRef, renderStatus }: SidebarContentProps) {
  const academicText = useAcademicTerminology();
  function withTooltip(label: string, button: ReactNode) {
    return <Tooltip label={label} placement="right" offset={12} isDisabled={!labelsHidden}>{button}</Tooltip>;
  }

  return <>
    <header className={styles.header}>
      <span className={styles.logo}>
        <img src="/moddue-logo.svg" alt="" className={styles.mark} />
        {labelsHidden ? <VisuallyHidden elementType="span">Moddue</VisuallyHidden> : <span className={styles.logoText}>Moddue</span>}
      </span>
      {withTooltip(headerActionLabel, headerAction)}
    </header>
    <div className={styles.actions}>
      {withTooltip('Add task or event', <Button iconOnly={labelsHidden} iconSize={20}
        ref={addTaskRef} aria-label="Add task or event" icon={<Plus size={16} />} expandTouchTarget className={styles.action} onPress={onAddTask}>
        {!labelsHidden && 'Add'}
      </Button>)}
    </div>
    <nav id={navigationId} className={styles.navigation} aria-label="Main navigation">
      {pages.filter(page => page.inSidebar !== false).map(({ id, title, icon: Outline, filledIcon: Filled = Outline }) => <div key={id} className={id === 'handbooks' ? styles.groupStart : undefined}>
        {withTooltip(academicText(title), <Button
          variant="plain" iconOnly={labelsHidden} iconSize={20} aria-label={academicText(title)} aria-current={id === currentPage ? 'page' : undefined}
          icon={id === currentPage ? <Filled size={16} /> : <Outline size={16} />}
          onPress={() => onNavigate(id)} expandTouchTarget className={styles.destination}>
          {!labelsHidden && academicText(title)}
        </Button>)}
      </div>)}
    </nav>
    <div className={styles.status}>
      {renderStatus?.({ compressed, labelsHidden, className: styles.destination })}
    </div>
  </>;
}
