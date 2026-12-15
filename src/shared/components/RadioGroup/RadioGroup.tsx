// Shared radio group built on React Aria.
import {
  Label,
  Radio,
  RadioGroup as AriaRadioGroup,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';
import { FieldSupport } from '../Fields/FieldSupport';
import styles from './RadioGroup.module.css';

type RadioGroupOption = {
  value: string;
  label: string;
  isDisabled?: boolean;
};

type RadioGroupProps = Omit<AriaRadioGroupProps, 'children' | 'className'> & {
  label: string;
  /** Names the group for assistive technology only, where a heading already shows the label. */
  isLabelHidden?: boolean;
  options: RadioGroupOption[];
  description?: string;
  errorMessage?: string;
};
export function RadioGroup({
  label,
  isLabelHidden = false,
  options,
  description,
  errorMessage,
  isRequired = true,
  ...props
}: RadioGroupProps) {
  return (
    <AriaRadioGroup {...props} isRequired={isRequired} className={styles.group} aria-label={isLabelHidden ? label : undefined}>
      {!isLabelHidden && <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>}
      <div className={styles.options}>
        {options.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            isDisabled={option.isDisabled}
            className={styles.radio}
          >
            <span aria-hidden="true" className={styles.target}>
              <span className={styles.indicator}><span className={styles.selectedMark} /></span>
            </span>
            <span className={styles.optionLabel}>{option.label}</span>
          </Radio>
        ))}
      </div>
      <FieldSupport description={description} errorMessage={errorMessage} />
    </AriaRadioGroup>
  );
}
