// Shared single-line or multiline text field.
import type { CSSProperties } from 'react';
import {
  TextField as AriaTextField, Label, Input, TextArea,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { FieldSupport } from './FieldSupport';
import styles from './Fields.module.css';

type TextFieldProps = Omit<AriaTextFieldProps, 'children' | 'className'> & {
  label: string;
  /** For a field whose dialog title already says the same; the label is then only read out. */
  isLabelHidden?: boolean;
  placeholder?: string;
  description?: string;
  errorMessage?: string;
  multiline?: boolean;
  minRows?: number;
  maxRows?: number;
};
export function TextField({
  label,
  isLabelHidden = false,
  placeholder,
  description,
  errorMessage,
  multiline = false,
  minRows: requestedMinRows = 3,
  maxRows: requestedMaxRows = 8,
  isRequired = true,
  ...props
}: TextFieldProps) {
  const minRows = Number.isSafeInteger(requestedMinRows) && requestedMinRows > 0 ? requestedMinRows : 3;
  const requestedMax = Number.isSafeInteger(requestedMaxRows) && requestedMaxRows > 0 ? requestedMaxRows : 8;
  const maxRows = Math.max(minRows, requestedMax);
  const control = multiline ? (
    <div className={styles.textareaFrame}>
      <TextArea
        className={styles.textarea}
        placeholder={placeholder}
        rows={minRows}
        style={{ '--textarea-min-rows': minRows, '--textarea-max-rows': maxRows } as CSSProperties}
      />
    </div>
  ) : (
    <Input className={styles.input} placeholder={placeholder} />
  );

  return (
    <AriaTextField {...props} aria-label={isLabelHidden ? label : undefined} isRequired={isRequired} className={styles.field}>
      {!isLabelHidden && <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>}
      {control}
      <FieldSupport description={description} errorMessage={errorMessage} />
    </AriaTextField>
  );
}
