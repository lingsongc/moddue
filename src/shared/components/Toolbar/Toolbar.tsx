// A floating toolbar with its buttons and toggles: one Tab stop, with arrow keys between its controls. Controls that don't
// fit scroll sideways, by touch or mouse wheel. A button showing only an icon is named by its label, which also shows as a
// tooltip.
import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Separator, ToggleButton, Toolbar as AriaToolbar, type ButtonProps, type ToggleButtonProps } from 'react-aria-components';
import { Tooltip } from '../Tooltip/Tooltip';
import styles from './Toolbar.module.css';

type ToolbarButtonProps = Omit<ButtonProps, 'children' | 'className' | 'aria-label'> & { label: string; className?: string } & (
  // Without an icon, the button shows its own content.
  | { icon: ReactNode; children?: never }
  | { icon?: never; children: ReactNode }
);
type ToolbarToggleProps = Omit<ToggleButtonProps, 'children' | 'className' | 'aria-label'> & { label: string; icon: ReactNode };

type ToolbarProps = {
  label: string;
  /** Small is compact for a mouse; touch keeps the default size. */
  size?: 'default' | 'small';
  children: ReactNode;
};

export function Toolbar({ label, size = 'default', children }: ToolbarProps) {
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
  return <div className={styles.toolbar} data-size={size}>
    <AriaToolbar ref={scroller} className={styles.scroller} aria-label={label}>{children}</AriaToolbar>
  </div>;
}

/** A line between groups of controls. */
export function ToolbarSeparator() {
  return <Separator orientation="vertical" className={styles.separator} />;
}

export function ToolbarButton({ label, icon, children, className, ...props }: ToolbarButtonProps) {
  const button = <Button {...props} className={[styles.tool, className].filter(Boolean).join(' ')} aria-label={label}>{icon ?? children}</Button>;
  return icon ? <Tooltip label={label}>{button}</Tooltip> : button;
}

export function ToolbarToggle({ label, icon, ...props }: ToolbarToggleProps) {
  return <Tooltip label={label}>
    <ToggleButton {...props} className={styles.tool} aria-label={label}>{icon}</ToggleButton>
  </Tooltip>;
}
