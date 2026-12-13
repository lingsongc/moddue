// Expandable weekly class entry with its summary and fields inside the manual timetable editor.
import type { Ref } from 'react';
import { X, ChevronDown, ChevronUp } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { minutesToTime, timeToMinutes } from '../../../time/clockTime';
import { classTypeOptions, weekdayOptions, weeksLabel, type SessionDraft, type WeekPattern } from '../timetableDraft';
import { ClassSummary } from './ModuleParts';
import styles from './ManualTimetableEditor.module.css';

const repeatOptions: { id: Exclude<WeekPattern['kind'], 'selected'>; label: string }[] = [
  { id: 'all', label: 'Every Week' }, { id: 'odd', label: 'Odd Weeks' }, { id: 'even', label: 'Even Weeks' },
];

type ManualClassFieldsProps = {
  value: SessionDraft;
  index: number;
  classTypes: string[];
  autoFocus?: boolean;
  expanded: boolean;
  onToggle(): void;
  toggleRef?: Ref<HTMLButtonElement>;
  onChange: (change: Partial<SessionDraft>) => void;
  onRemove: () => void;
};

export function ManualClassFields({ value, index, classTypes, autoFocus, expanded, onToggle, toggleRef, onChange, onRemove }: ManualClassFieldsProps) {
  const typeOptions = classTypeOptions(classTypes, value.type).map(type => ({ id: type, label: type || 'None' }));
  const label = `Class ${index + 1}`;
  return <section className={styles.classFields} aria-label={label}>
    <div className={styles.classHeader}>
      <h5><Button ref={toggleRef} type="button" variant="plain" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={expanded ? `class-${value.id}` : undefined} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">{label}</Button></h5>
      <Button type="button" variant="plain" color="var(--error)" iconOnly icon={<X size={16} />} aria-label={`Remove class ${index + 1}`} onPress={onRemove} />
    </div>
    {!expanded && <ClassSummary className={styles.classSummary} classes={[value]} />}
    {expanded && <div id={`class-${value.id}`} className={styles.classBody}>
      <div className={styles.pair}>
        <Selector label="Weekday" options={weekdayOptions} autoFocus={autoFocus}
          selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
        <Selector label="Repeats" options={value.weeks?.kind === 'selected' ? [...repeatOptions, { id: 'selected', label: weeksLabel(value.weeks)! }] : repeatOptions}
          selectedKey={value.weeks?.kind ?? 'all'} onSelectionChange={kind => {
            const repeat = repeatOptions.find(option => option.id === kind);
            if (repeat) onChange({ weeks: { kind: repeat.id } });
          }} />
      </div>
      <div className={styles.pair}>
        <TimePicker minuteStep={15} label="Start Time" value={toTime(value.start)} onChange={time => onChange({ start: toMinutes(time) })} />
        <TimePicker minuteStep={15} label="End Time" value={toTime(value.end)} onChange={time => onChange({ end: toMinutes(time) })} />
      </div>
      <TextField label="Location" isRequired={false} value={value.location} onChange={location => onChange({ location })} />
      <div className={styles.pair}>
        <Selector label="Class Type" isRequired={false} options={typeOptions}
          selectedKey={value.type} onSelectionChange={type => onChange({ type: String(type) })} />
        <TextField label="Group" isRequired={false} value={value.group} onChange={group => onChange({ group })} />
      </div>
    </div>}
  </section>;
}

function toTime(minutes: number | null) {
  return minutes === null ? null : minutesToTime(minutes);
}

function toMinutes(time: TimeValue | null) {
  return time ? timeToMinutes(time) : null;
}
