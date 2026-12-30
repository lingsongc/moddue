// A floating toolbar with its buttons and toggles: one Tab stop, with arrow keys between its controls. Controls that don't
// fit scroll sideways, by touch or mouse wheel. A button showing only an icon is named by its label, which also shows as a
// tooltip. Its buttons are the shared Button.
import { useEffect, useRef, type ReactNode } from 'react';
import { MoreHorizontal } from '@keyline-icons/react';
import { Separator, Toolbar as AriaToolbar, type ButtonProps, type ToggleButtonProps } from 'react-aria-components';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import styles from './Toolbar.module.css';

type ToolbarButtonProps = Omit<ButtonProps, 'children' | 'className' | 'style' | 'aria-label'> & { label: string; className?: string } & (
  // An icon on its own is square; with content, it leads it.
  | { icon: ReactNode; children?: ReactNode }
  | { icon?: never; children: ReactNode }
);
type ToolbarToggleProps = Omit<ToggleButtonProps, 'children' | 'className' | 'style' | 'aria-label'> & { label: string; icon: ReactNode };

type ToolbarProps = { label: string; children: ReactNode };

export function Toolbar({ label, children }: ToolbarProps) {
  return <ToolbarSurface><ToolbarRow label={label}>{children}</ToolbarRow></ToolbarSurface>;
}

/** The bar itself, for one that holds several rows of controls. */
export function ToolbarSurface({ className, children }: Omit<ToolbarProps, 'label'> & { className?: string }) {
  return <div className={[styles.toolbar, className].filter(Boolean).join(' ')}>{children}</div>;
}

type CompactToolbarProps = ToolbarProps & {
  /** Names the More button and the rows it opens. */
  moreLabel: string;
  more: ReactNode;
  showsMore: boolean;
  onShowsMore(shows: boolean): void;
  isDisabled?: boolean;
};

/** For where the controls don't fit in one row: the most used ones and a More button that opens the rest in rows above. */
export function CompactToolbar({ label, children, moreLabel, more, showsMore, onShowsMore, isDisabled }: CompactToolbarProps) {
  return <ToolbarSurface className={styles.compact}>
    {showsMore && <ToolbarRow label={moreLabel} wraps>{more}</ToolbarRow>}
    <ToolbarRow label={label}>
      {children}
      <ToolbarToggle label={moreLabel} icon={<MoreHorizontal />} isSelected={showsMore} isDisabled={isDisabled} preventFocusOnPress onPress={() => onShowsMore(!showsMore)} />
    </ToolbarRow>
  </ToolbarSurface>;
}

/** One row of a bar's controls, scrolling on its own, or going on to more rows when it wraps. */
export function ToolbarRow({ label, wraps = false, children }: Pick<ToolbarProps, 'label' | 'children'> & { wraps?: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Added by hand because React's wheel listener can't stop the page from scrolling too.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const scroll = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const room = event.deltaY > 0 ? element.scrollWidth - element.clientWidth - element.scrollLeft : element.scrollLeft;
      // At either end the wheel scrolls the page as usual.
      if (room < 1) return;
      event.preventDefault();
      element.scrollLeft += event.deltaY;
    };
    element.addEventListener('wheel', scroll, { passive: false });
    return () => element.removeEventListener('wheel', scroll);
  }, []);
  return <AriaToolbar ref={scroller} className={styles.scroller} data-wraps={wraps || undefined} aria-label={label}>{children}</AriaToolbar>;
}

/** A line between groups of controls. */
export function ToolbarSeparator() {
  return <Separator orientation="vertical" className={styles.separator} />;
}

export function ToolbarButton({ label, icon, children, className, ...props }: ToolbarButtonProps) {
  const iconOnly = children === undefined;
  const button = <Button {...props} variant="plain" color="var(--text-primary)" className={[styles.tool, className].filter(Boolean).join(' ')}
    aria-label={label} iconOnly={iconOnly} icon={icon}>{children}</Button>;
  return iconOnly ? <Tooltip label={label}>{button}</Tooltip> : button;
}

export function ToolbarToggle({ label, icon, isSelected = false, ...props }: ToolbarToggleProps) {
  return <Tooltip label={label}>
    <Button {...props as Omit<ButtonProps, 'children' | 'className' | 'style'>} variant="plain" color="var(--text-primary)" className={styles.tool}
      aria-label={label} iconOnly icon={icon} isSelected={isSelected} />
  </Tooltip>;
}
