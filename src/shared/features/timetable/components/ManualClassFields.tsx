// Expandable weekly class inside the manual timetable editor: its day, time and type as the header, over its fields.
import type { Ref } from 'react';
import { ChevronDown, ChevronUp } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { minutesToTime, timeToMinutes } from '../../../time/clockTime';
import { classTypeOptions, weekdayOptions, weeksLabel, type SessionDraft, type WeekPattern } from '../timetableDraft';
import { classText } from './ModuleParts';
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
  return <section className={styles.classFields} aria-label={`Class ${index + 1}`}>
    <h5 className={styles.classHeader}><Button ref={toggleRef} type="button" variant="plain" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={expanded ? `class-${value.id}` : undefined} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">{classText(value)}</Button></h5>
    {expanded && <div id={`class-${value.id}`} className={styles.classBody}>
      <FieldPair kind="compact">
        <Selector label="Weekday" options={weekdayOptions} autoFocus={autoFocus}
          selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
        <Selector label="Repeats" options={value.weeks?.kind === 'selected' ? [...repeatOptions, { id: 'selected', label: weeksLabel(value.weeks)! }] : repeatOptions}
          selectedKey={value.weeks?.kind ?? 'all'} onSelectionChange={kind => {
            const repeat = repeatOptions.find(option => option.id === kind);
            if (repeat) onChange({ weeks: { kind: repeat.id } });
          }} />
      </FieldPair>
      <FieldPair kind="compact">
        <TimePicker minuteStep={15} label="Start Time" value={toTime(value.start)} onChange={time => onChange({ start: toMinutes(time) })} />
        <TimePicker minuteStep={15} label="End Time" value={toTime(value.end)} onChange={time => onChange({ end: toMinutes(time) })} />
      </FieldPair>
      <TextField label="Location" isRequired={false} value={value.location} onChange={location => onChange({ location })} />
      <FieldPair kind="compact">
        <Selector label="Class Type" isRequired={false} options={typeOptions}
          selectedKey={value.type} onSelectionChange={type => onChange({ type: String(type) })} />
        <TextField label="Group" isRequired={false} value={value.group} onChange={group => onChange({ group })} />
      </FieldPair>
      <div className={styles.classActions}><Button type="button" variant="plain" color="var(--error)" aria-label={`Remove class ${index + 1}`} onPress={onRemove}>Remove class</Button></div>
    </div>}
  </section>;
}

function toTime(minutes: number | null) {
  return minutes === null ? null : minutesToTime(minutes);
}

function toMinutes(time: TimeValue | null) {
  return time ? timeToMinutes(time) : null;
}
