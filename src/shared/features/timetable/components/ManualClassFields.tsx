// Expandable weekly class inside the manual timetable editor: its day, time and type as the header, over its fields.
import type { Ref } from 'react';
import { ChevronDown, ChevronUp } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { minutesToTime, timeToMinutes } from '../../../time/clockTime';
import { classTypeOptions, weekdayOptions, type SessionDraft, type WeekPattern } from '../timetableDraft';
import { classText } from './ModuleParts';
import styles from './ManualTimetableEditor.module.css';

const repeatOptions: { id: WeekPattern['kind']; label: string }[] = [
  { id: 'all', label: 'Every Week' }, { id: 'odd', label: 'Odd Weeks' }, { id: 'even', label: 'Even Weeks' }, { id: 'selected', label: 'Selected Weeks' },
];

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
  const typeOptions = classTypeOptions(classTypes, value.type).map(type => ({ id: type, label: type || 'None' }));
  const selectedWeeks = value.weeks?.kind === 'selected' ? value.weeks.weeks : null;
  // An import can name weeks beyond the Handbook's, which stay choosable so they are not lost.
  const weekOptions = Array.from({ length: Math.max(weekCount, ...(selectedWeeks ?? [])) }, (_, week) => ({ id: String(week + 1), label: String(week + 1) }));
  return <section className={styles.classFields} aria-label={`Class ${index + 1}`}>
    <h5 className={styles.classHeader}><Button ref={toggleRef} type="button" variant="plain" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={expanded ? `class-${value.id}` : undefined} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">{classText(value)}</Button></h5>
    {expanded && <div id={`class-${value.id}`} className={styles.classBody}>
      <FieldPair kind="compact">
        <Selector label="Weekday" options={weekdayOptions} autoFocus={autoFocus}
          selectedKey={value.day} onSelectionChange={day => onChange({ day: String(day) })} />
        <Selector label="Repeats" options={repeatOptions}
          selectedKey={value.weeks?.kind ?? 'all'} onSelectionChange={kind => {
            if (kind === 'selected') onChange({ weeks: { kind, weeks: selectedWeeks ?? weekOptions.map(option => Number(option.id)) } });
            else if (kind === 'all' || kind === 'odd' || kind === 'even') onChange({ weeks: { kind } });
          }} />
      </FieldPair>
      {selectedWeeks && <FilterChips label="Weeks" selectionMode="multiple" options={weekOptions}
        selectedKeys={selectedWeeks.map(String)}
        onSelectionChange={keys => onChange({ weeks: { kind: 'selected', weeks: [...keys].map(Number).sort((a, b) => a - b) } })} />}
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
  return minutes === null ? null : minutesToTime(Math.min(minutes, 24 * 60 - 1));
}

function toMinutes(time: TimeValue | null) {
  return time ? timeToMinutes(time) : null;
}
