// Inline weekly class fields inside a module's manual timetable editor.
import { Time } from '@internationalized/date';
import { X } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { weekdayOptions, type SessionDraft } from '../timetableDraft';
import styles from './ManualTimetableEditor.module.css';

const classTypes = ['', 'Lecture', 'Tutorial', 'Lab', 'Recitation', 'Sectional'].map(type => ({ id: type, label: type || 'None' }));

type ManualClassFieldsProps = {
  value: SessionDraft;
  index: number;
  autoFocus?: boolean;
  onChange: (change: Partial<SessionDraft>) => void;
  onRemove: () => void;
};

export function ManualClassFields({ value, index, autoFocus, onChange, onRemove }: ManualClassFieldsProps) {
  return <fieldset className={styles.classFields}>
    <legend>Class {index + 1}</legend>
    <div className={styles.classActions}>
      <Button type="button" variant="text" iconOnly icon={<Icon icon={X} />} aria-label={`Remove class ${index + 1}`} onPress={onRemove} />
    </div>
    <Selector label="Weekday" options={weekdayOptions} autoFocus={autoFocus}
      selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
    <div className={styles.pair}>
      <TimePicker minuteStep={15} label="Start Time" value={toTime(value.start)} onChange={time => onChange({ start: toMinutes(time) })} />
      <TimePicker minuteStep={15} label="End Time" value={toTime(value.end)} onChange={time => onChange({ end: toMinutes(time) })} />
    </div>
    <TextField label="Location" isRequired={false} value={value.location} onChange={location => onChange({ location })} />
    <div className={styles.pair}>
      <Selector label="Class Type" isRequired={false} options={classTypes}
        selectedKey={value.type} onSelectionChange={type => onChange({ type: String(type) })} />
      <TextField label="Group" isRequired={false} value={value.group} onChange={group => onChange({ group })} />
    </div>
  </fieldset>;
}

function toTime(minutes: number | null) {
  return minutes === null ? null : new Time(Math.floor(minutes / 60), minutes % 60);
}

function toMinutes(time: TimeValue | null) {
  return time ? time.hour * 60 + time.minute : null;
}
