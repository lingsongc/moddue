// One module in the manual timetable editor: its header, collapsed class summary or expanded edit form.
import type { FormEvent, Ref } from 'react';
import { Plus, ChevronDown, ChevronUp, Check, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import {
  formatMinutes, moduleColours, moduleLabel, weekdayLabel, type ModuleDraft, type SessionDraft,
} from '../timetableDraft';
import { countLabel } from '../../../text/countLabel';
import { ManualClassFields } from './ManualClassFields';
import styles from './ManualTimetableEditor.module.css';

type ModuleSectionProps = {
  module: ModuleDraft;
  index: number;
  classes: SessionDraft[];
  expanded: boolean;
  usesCodes: boolean;
  error: string | null;
  newClassId: string | null;
  saving: boolean;
  toggleRef: Ref<HTMLButtonElement>;
  onToggle: () => void;
  onRemove: () => void;
  onChange: (change: Partial<ModuleDraft>) => void;
  onDone: () => void;
  onAddClass: () => void;
  onChangeClass: (id: string, change: Partial<SessionDraft>) => void;
  onRemoveClass: (id: string) => void;
};

export function ModuleSection({
  module, index, classes, expanded, usesCodes, error, newClassId, saving, toggleRef,
  onToggle, onRemove, onChange, onDone, onAddClass, onChangeClass, onRemoveClass,
}: ModuleSectionProps) {
  const label = moduleLabel(module) || `Module ${index + 1}`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onDone();
  };

  return <section className={styles.moduleSection} aria-label={label}>
    <div className={styles.moduleHeader}>
      <span className={styles.dot} style={{ background: `var(--module-${module.colour ?? moduleColours[0].id})` }} />
      <h3><Button ref={toggleRef} variant="text" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={`module-${module.id}`} onPress={onToggle}
        icon={<Icon icon={expanded ? ChevronUp : ChevronDown} />} iconPosition="right">
        {label} · {countLabel(classes.length, 'class', 'classes')}
      </Button></h3>
      <Button variant="text" iconOnly icon={<Icon icon={X} />} aria-label={`Remove ${label}`} onPress={onRemove} />
    </div>
    {!expanded && classes.length > 0 && <ClassSummary classes={classes} />}
    {expanded && <form id={`module-${module.id}`} className={styles.moduleBody} onSubmit={submit}>
      {error && <InlineNotice tone="error" announcement="assertive">{error}</InlineNotice>}
      <div className={styles.columns}>
        <div className={styles.details}>
          {usesCodes && <TextField label="Module Code" value={module.code} onChange={code => onChange({ code })} />}
          <TextField label="Module Title" isRequired={!usesCodes} value={module.title} onChange={title => onChange({ title })} />
          {module.colour !== null && <ModuleColourField value={module.colour} onChange={colour => onChange({ colour })} />}
        </div>
        <div className={styles.classList}>
          <h4>Classes</h4>
          {classes.map((session, classIndex) => <ManualClassFields key={session.id} value={session} index={classIndex}
            autoFocus={session.id === newClassId}
            onChange={change => onChangeClass(session.id, change)} onRemove={() => onRemoveClass(session.id)} />)}
          <div><Button type="button" variant="tonal" icon={<Icon icon={Plus} />} onPress={onAddClass}>Add class</Button></div>
        </div>
      </div>
      <div className={styles.formActions}><Button type="submit" icon={<Icon icon={Check} />} isPending={saving}>Done</Button></div>
    </form>}
  </section>;
}

function ClassSummary({ classes }: { classes: SessionDraft[] }) {
  return <ul className={styles.summary}>
    {classes.map(item => <li key={item.id}>
      {weekdayLabel(item.day)} · {formatMinutes(item.start)}–{formatMinutes(item.end)}
      {[item.type, item.group, item.location].filter(Boolean).map((detail, index) => <span key={index}> · {detail}</span>)}
    </li>)}
  </ul>;
}

function ModuleColourField({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  return <fieldset className={styles.colourField}><legend>Module Colour</legend>
    <div className={styles.colours}>{moduleColours.map(colour => <Button key={colour.id} variant="icon" type="button"
      color={`var(--module-${colour.id})`} onColor="var(--on-module)" aria-label={`${colour.label} module colour`} aria-pressed={value === colour.id}
      onPress={() => onChange(colour.id)}>
      {value === colour.id && <Icon icon={Check} />}
    </Button>)}</div>
  </fieldset>;
}
