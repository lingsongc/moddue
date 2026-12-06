// Inline weekly class fields inside a module's manual timetable editor.
import { Time } from '@internationalized/date';
import { X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { weekdays, type SessionDraft } from '../timetableDraft';
import styles from './ManualTimetablePage.module.css';

const classTypes = ['', 'Lecture', 'Tutorial', 'Lab', 'Recitation', 'Sectional'];

type ManualClassFieldsProps = {
  value: SessionDraft;
  index: number;
  onChange: (change: Partial<SessionDraft>) => void;
  onRemove: () => void;
};

export function ManualClassFields({ value, index, onChange, onRemove }: ManualClassFieldsProps) {
  return <fieldset id={`class-${value.id}`} className={styles.classFields}>
    <legend>Class {index + 1}</legend>
    <div className={styles.classActions}>
      <Button type="button" variant="text" iconOnly icon={<Icon icon={X} />} aria-label={`Remove class ${index + 1}`} onPress={onRemove} />
    </div>
    <Selector label="Weekday" options={weekdays.map(day => ({ id: day, label: day.charAt(0).toUpperCase() + day.slice(1) }))}
      selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
    <div className={styles.pair}>
      <TimePicker minuteStep={15} label="Start Time" value={Number.isFinite(value.start) ? new Time(Math.floor(value.start / 60), value.start % 60) : null}
        onChange={time => onChange({ start: time ? time.hour * 60 + time.minute : NaN })} />
      <TimePicker minuteStep={15} label="End Time" value={Number.isFinite(value.end) ? new Time(Math.floor(value.end / 60), value.end % 60) : null}
        onChange={time => onChange({ end: time ? time.hour * 60 + time.minute : NaN })} />
    </div>
    <TextField label="Location" isRequired={false} value={value.location} onChange={location => onChange({ location })} />
    <div className={styles.pair}>
      <Selector label="Class Type" isRequired={false} options={classTypes.map(type => ({ id: type, label: type || 'None' }))}
        selectedKey={value.type} onSelectionChange={type => onChange({ type: String(type) })} />
      <TextField label="Group" isRequired={false} value={value.group} onChange={group => onChange({ group })} />
    </div>
  </fieldset>;
}
