// One module in the manual timetable editor: its header, collapsed class summary or expanded edit form.
import { useEffect, useRef, type FormEvent, type Ref } from 'react';
import { Plus, ChevronDown, ChevronUp, Check, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { moduleColourValue, moduleLabel, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import { countLabel } from '../../../text/countLabel';
import { ManualClassFields } from './ManualClassFields';
import { ClassSummary, ModuleColourField } from './ModuleParts';
import styles from './ManualTimetableEditor.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type ModuleSectionProps = {
  module: ModuleDraft;
  index: number;
  classes: SessionDraft[];
  expanded: boolean;
  usesCodes: boolean;
  classTypes: string[];
  error: { message: string; classId?: string } | null;
  /** Offered with the error when the module was deleted elsewhere. */
  onRestore?(): void;
  newClassId: string | null;
  openClassId: string | null;
  onToggleClass(id: string): void;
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
  module, index, classes, expanded, usesCodes, classTypes, error, onRestore, newClassId, openClassId, onToggleClass, saving, toggleRef,
  onToggle, onRemove, onChange, onDone, onAddClass, onChangeClass, onRemoveClass,
}: ModuleSectionProps) {
  const academicText = useAcademicTerminology();
  const classToggles = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!error?.classId) return;
    const id = error.classId;
    classToggles.current.get(id)?.focus();
  }, [error]);
  const label = moduleLabel(module) || `${academicText('Module')} ${index + 1}`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onDone();
  };

  return <section className={styles.moduleSection} aria-label={label}>
    <div className={styles.moduleHeader}>
      <span className={styles.dot} style={{ background: moduleColourValue(module.colour) }} />
      <h3><Button ref={toggleRef} variant="plain" width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={`module-${module.id}`} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">
        {label} · {countLabel(classes.length, 'class', 'classes')}
      </Button></h3>
      <Button variant="plain" color="var(--error)" iconOnly icon={<X size={16} />} aria-label={`Remove ${label}`} onPress={onRemove} />
    </div>
    {!expanded && classes.length > 0 && <ClassSummary className={styles.summary} classes={classes} />}
    {expanded && <form id={`module-${module.id}`} className={styles.moduleBody} onSubmit={submit}>
      {error && <InlineNotice tone="error" announcement="assertive"
        action={onRestore && <Button variant="plain" isDisabled={saving} onPress={onRestore}>Restore</Button>}>{academicText(error.message)}</InlineNotice>}
      <div className={styles.columns}>
        <div className={styles.details}>
          {usesCodes && <TextField label={academicText('Module Code')} value={module.code} onChange={code => onChange({ code })} />}
          <TextField label={academicText('Module Title')} isRequired={!usesCodes} value={module.title} onChange={title => onChange({ title })} />
          {module.colour !== null && <ModuleColourField value={module.colour} onChange={colour => onChange({ colour })} />}
        </div>
        <div className={styles.classList}>
          <h4>Classes</h4>
          {classes.map((session, classIndex) => <ManualClassFields key={session.id} value={session} index={classIndex} classTypes={classTypes}
            autoFocus={session.id === newClassId} expanded={session.id === openClassId}
            onToggle={() => onToggleClass(session.id)}
            toggleRef={element => {
              if (element) classToggles.current.set(session.id, element);
              else classToggles.current.delete(session.id);
            }}
            onChange={change => onChangeClass(session.id, change)} onRemove={() => onRemoveClass(session.id)} />)}
          <div><Button type="button" variant="tonal" icon={<Plus size={16} />} onPress={onAddClass}>Add class</Button></div>
        </div>
      </div>
      <div className={styles.formActions}><Button type="submit" icon={<Check size={16} />} isPending={saving}>Done</Button></div>
    </form>}
  </section>;
}
