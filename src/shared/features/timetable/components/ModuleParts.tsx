// Module pieces shared by the Manual timetable editor and the module page: each class in one line, and the module colour
// swatches.
import { Check } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { formatMinutes, moduleColours, weekdayLabel, weeksLabel, type SessionDraft } from '../timetableDraft';
import styles from './ModuleParts.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

export function classText(item: SessionDraft): string {
  return [weekdayLabel(item.day), `${formatMinutes(item.start)}–${formatMinutes(item.end)}`, weeksLabel(item.weeks), item.type, item.group, item.location]
    .filter(Boolean).join(' · ');
}

export function ClassSummary({ classes, className = '' }: { classes: SessionDraft[]; className?: string }) {
  return <ul className={`${styles.summary} ${className}`}>
    {classes.map(item => <li key={item.id}>{classText(item)}</li>)}
  </ul>;
}

export function ModuleColourField({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  const academicText = useAcademicTerminology();
  return <fieldset className={styles.colourField}><legend>{academicText('Module Colour')}</legend>
    <div className={styles.colours}>{moduleColours.map(colour => <Button key={colour.id} iconOnly type="button"
      color={`var(--module-${colour.id})`} onColor="var(--on-module)" aria-label={`${colour.label} ${academicText('module colour')}`} aria-pressed={value === colour.id}
      onPress={() => onChange(colour.id)}>
      {value === colour.id && <Check size={16} />}
    </Button>)}</div>
  </fieldset>;
}
