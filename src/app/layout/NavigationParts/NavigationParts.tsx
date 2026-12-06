// Pieces shared by the app view's bottom bar and navigation rail: the rotated Add task button and a destination button.
import type { CSSProperties } from 'react';
import { Button } from 'react-aria-components';
import { Plus, X } from '@keyline-icons/react';
import { Icon, type CustomIcon } from '../../../shared/components/Icon';
import styles from './NavigationParts.module.css';

// While the Add task page is open, the button becomes Cancel task.
export function AddTaskButton({ cancelling, onPress, className = '' }: { cancelling: boolean; onPress: () => void; className?: string }) {
  return <Button className={`${styles.addTask} ${className}`} aria-label={cancelling ? 'Cancel task' : 'Add task'}
    type="button" onPress={onPress}>
    <span><Icon icon={cancelling ? X : Plus} size={24} aria-hidden="true" /></span>
  </Button>;
}

type NavigationDestinationProps = {
  label: string;
  icon: CustomIcon;
  current: boolean;
  onPress: () => void;
  className?: string;
  style?: CSSProperties;
};

export function NavigationDestination({ label, icon, current, onPress, className = '', style }: NavigationDestinationProps) {
  return <Button type="button" className={`${styles.destination} ${className}`} aria-current={current ? 'page' : undefined}
    onPress={onPress} style={style}>
    <Icon icon={icon} filled={current} size={24} aria-hidden="true" />
    <span>{label}</span>
  </Button>;
}
