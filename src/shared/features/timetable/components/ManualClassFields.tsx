// Inline weekly class fields inside a module's manual timetable editor.
import { X } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { minutesToTime, timeToMinutes } from '../../../time/clockTime';
import { weekdayOptions, weeksLabel, type SessionDraft, type WeekPattern } from '../timetableDraft';
import styles from './ManualTimetableEditor.module.css';

const repeatOptions = [{ id: 'all', label: 'Every Week' }, { id: 'odd', label: 'Odd Weeks' }, { id: 'even', label: 'Even Weeks' }];

type ManualClassFieldsProps = {
  value: SessionDraft;
  index: number;
  classTypes: string[];
  autoFocus?: boolean;
  onChange: (change: Partial<SessionDraft>) => void;
  onRemove: () => void;
};

export function ManualClassFields({ value, index, classTypes, autoFocus, onChange, onRemove }: ManualClassFieldsProps) {
  // A saved type the education level doesn't offer, such as one from an import, stays listed so it isn't lost.
  const typeOptions = ['', ...classTypes, ...(value.type && !classTypes.includes(value.type) ? [value.type] : [])]
    .map(type => ({ id: type, label: type || 'None' }));
  return <fieldset className={styles.classFields}>
    <legend>Class {index + 1}</legend>
    <div className={styles.classActions}>
      <Button type="button" variant="text" iconOnly icon={<X size={16} />} aria-label={`Remove class ${index + 1}`} onPress={onRemove} />
    </div>
    <div className={styles.pair}>
      <Selector label="Weekday" options={weekdayOptions} autoFocus={autoFocus}
        selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
      <Selector label="Repeats" options={value.weeks?.kind === 'selected' ? [...repeatOptions, { id: 'selected', label: weeksLabel(value.weeks)! }] : repeatOptions}
        selectedKey={value.weeks?.kind ?? 'all'} onSelectionChange={kind => {
          if (kind !== 'selected') onChange({ weeks: { kind: kind as Exclude<WeekPattern['kind'], 'selected'> } });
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
  </fieldset>;
}

function toTime(minutes: number | null) {
  return minutes === null ? null : minutesToTime(minutes);
}

function toMinutes(time: TimeValue | null) {
  return time ? timeToMinutes(time) : null;
}
