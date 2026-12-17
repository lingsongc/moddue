// Expandable weekly class inside the manual timetable editor: its day, time and type as the header, over its fields.
import type { Ref } from 'react';
import { ChevronDown, ChevronUp } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { SessionDraft } from '../timetableDraft';
import { ClassFieldsBody } from './ClassFieldsBody';
import { classText } from './ModuleParts';
import styles from './ManualTimetableEditor.module.css';

type ManualClassFieldsProps = {
  value: SessionDraft;
  index: number;
  classTypes: string[];
  /** How many teaching weeks the Handbook has, for choosing selected weeks. */
  weekCount: number;
  autoFocus?: boolean;
  expanded: boolean;
  onToggle(): void;
  toggleRef?: Ref<HTMLButtonElement>;
  onChange: (change: Partial<SessionDraft>) => void;
  onRemove: () => void;
};

export function ManualClassFields({ value, index, classTypes, weekCount, autoFocus, expanded, onToggle, toggleRef, onChange, onRemove }: ManualClassFieldsProps) {
  return <section className={styles.classFields} aria-label={`Class ${index + 1}`}>
    <h5 className={styles.classHeader}><Button ref={toggleRef} type="button" variant="plain" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={expanded ? `class-${value.id}` : undefined} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">{classText(value)}</Button></h5>
    {expanded && <div id={`class-${value.id}`} className={styles.classBody}>
      <ClassFieldsBody value={value} classTypes={classTypes} weekCount={weekCount} autoFocus={autoFocus} onChange={onChange} />
      <div className={styles.classActions}><Button type="button" variant="plain" color="var(--error)" aria-label={`Remove class ${index + 1}`} onPress={onRemove}>Remove class</Button></div>
    </div>}
  </section>;
}
