// Badge-shaped filter toggles grouped for single or multiple selection, with keyboard and accessible selection states.
import { Circle, Check } from '@keyline-icons/react';
import { ToggleButton, ToggleButtonGroup, type ToggleButtonGroupProps } from 'react-aria-components';
import styles from './FilterChips.module.css';

type FilterChipOption = { id: string; label: string; isDisabled?: boolean };
type FilterChipsProps = Omit<ToggleButtonGroupProps, 'children' | 'className' | 'orientation' | 'selectionMode'> & {
  label: string;
  options: FilterChipOption[];
  selectionMode: 'single' | 'multiple';
  scrollable?: boolean;
};

export function FilterChips({ label, options, selectionMode, scrollable = false, ...props }: FilterChipsProps) {
  return <ToggleButtonGroup {...props} aria-label={label} selectionMode={selectionMode} className={`${styles.group} ${scrollable ? styles.scrollable : ''}`}>
    {options.map(option => <ToggleButton key={option.id} id={option.id} isDisabled={option.isDisabled} className={styles.chip}>
      {({ isSelected }) => <>
        <span className={styles.icon} aria-hidden="true">{isSelected ? <Check size={16} /> : <Circle size={16} />}</span>
        <span className={styles.label}>{option.label}</span>
      </>}
    </ToggleButton>)}
  </ToggleButtonGroup>;
}
