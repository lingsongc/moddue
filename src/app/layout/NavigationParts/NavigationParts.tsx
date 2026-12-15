// Pieces shared by the app view's bottom bar and navigation rail: the rotated Add button and a destination button.
import type { ComponentType, CSSProperties } from 'react';
import { Button } from 'react-aria-components';
import { Plus, X, type IconProps } from '@keyline-icons/react';
import styles from './NavigationParts.module.css';

// While the page for adding or editing is open, the button becomes Cancel.
export function AddTaskButton({ cancelling, onPress, className = '' }: { cancelling: boolean; onPress: () => void; className?: string }) {
  return <Button className={`${styles.addTask} ${className}`} aria-label={cancelling ? 'Cancel' : 'Add task or event'}
    type="button" data-cancelling={cancelling || undefined} onPress={onPress}>
    <span>{cancelling ? <X size={24} aria-hidden="true" /> : <Plus size={24} aria-hidden="true" />}</span>
  </Button>;
}

type NavigationDestinationProps = {
  label: string;
  icon: ComponentType<IconProps>;
  filledIcon: ComponentType<IconProps>;
  current: boolean;
  onPress: () => void;
  className?: string;
  style?: CSSProperties;
};

export function NavigationDestination({ label, icon, filledIcon, current, onPress, className = '', style }: NavigationDestinationProps) {
  const Shown = current ? filledIcon : icon;
  return <Button type="button" className={`${styles.destination} ${className}`} aria-current={current ? 'page' : undefined}
    onPress={onPress} style={style}>
    <Shown size={24} aria-hidden="true" />
    <span>{label}</span>
  </Button>;
}
