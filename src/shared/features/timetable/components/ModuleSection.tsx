// One module in the manual timetable editor: a header in its colour, over its class summary or its edit form.
import { useEffect, useRef, type CSSProperties, type FormEvent, type Ref } from 'react';
import { Plus, ChevronDown, ChevronUp, Check, Bin } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { moduleColourValue, moduleLabel, type ModuleDraft, type ClassDraft } from '../timetableDraft';
import { countLabel } from '../../../text/countLabel';
import { ManualClassFields } from './ManualClassFields';
import { ClassSummary, ModuleColourField } from './ModuleParts';
import styles from './ManualTimetableEditor.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type ModuleSectionProps = {
  module: ModuleDraft;
  index: number;
  classes: ClassDraft[];
  expanded: boolean;
  usesCodes: boolean;
  classTypes: string[];
  weekCount: number;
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
  onChangeClass: (id: string, change: Partial<ClassDraft>) => void;
  onRemoveClass: (id: string) => void;
};

export function ModuleSection({
  module, index, classes, expanded, usesCodes, classTypes, weekCount, error, onRestore, newClassId, openClassId, onToggleClass, saving, toggleRef,
  onToggle, onRemove, onChange, onDone, onAddClass, onChangeClass, onRemoveClass,
}: ModuleSectionProps) {
  const academicText = useAcademicTerminology();
  const classToggles = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!error?.classId) return;
    const id = error.classId;
    classToggles.current.get(id)?.focus();
  }, [error]);
  const addClassButton = useRef<HTMLButtonElement>(null);
  const label = moduleLabel(module) || `${academicText('Module')} ${index + 1}`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onDone();
  };

  return <section aria-label={label} style={{ '--module-colour': moduleColourValue(module.colour) } as CSSProperties}>
    <h3 className={styles.moduleHeader}><Button ref={toggleRef} variant={module.colour ? 'primary' : 'tonal'}
        color={module.colour ? 'var(--module-colour)' : undefined} onColor={module.colour ? 'var(--on-module)' : undefined} width="100%" textAlign="left"
        aria-expanded={expanded} aria-controls={`module-${module.id}`} onPress={onToggle}
        icon={expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} iconPosition="right">
        {label} · {countLabel(classes.length, 'class', 'classes')}
      </Button></h3>
    {!expanded && classes.length > 0 && <ClassSummary className={styles.summary} classes={classes} />}
    {expanded && <form id={`module-${module.id}`} className={styles.moduleBody} onSubmit={submit}>
      {error && <InlineNotice tone="error" announcement="assertive"
        action={onRestore && <Button variant="text" expandTouchTarget isDisabled={saving} onPress={onRestore}>Restore</Button>}>{academicText(error.message)}</InlineNotice>}
      <div className={styles.columns}>
        <div className={styles.details}>
          {usesCodes && <TextField label={academicText('Module Code')} value={module.code} onChange={code => onChange({ code })} />}
          <TextField label={academicText('Module Title')} isRequired={!usesCodes} value={module.title} onChange={title => onChange({ title })} />
          {module.colour !== null && <ModuleColourField value={module.colour} onChange={colour => onChange({ colour })} />}
        </div>
        <div className={styles.classList}>
          <h4>Classes</h4>
          <div className={styles.rail}>
            {classes.map((classDraft, classIndex) => <ManualClassFields key={classDraft.id} value={classDraft} index={classIndex} classTypes={classTypes} weekCount={weekCount}
              autoFocus={classDraft.id === newClassId} expanded={classDraft.id === openClassId}
              onToggle={() => onToggleClass(classDraft.id)}
              toggleRef={element => {
                if (element) classToggles.current.set(classDraft.id, element);
                else classToggles.current.delete(classDraft.id);
              }}
              onChange={change => onChangeClass(classDraft.id, change)} onRemove={() => { onRemoveClass(classDraft.id); addClassButton.current?.focus(); }} />)}
            <div><Button ref={addClassButton} type="button" variant="tonal" icon={<Plus size={16} />} onPress={onAddClass}>Add class</Button></div>
          </div>
        </div>
      </div>
      <div className={styles.formActions}>
        <Button type="button" variant="plain" color="var(--error)" icon={<Bin size={16} />} isDisabled={saving}
          aria-label={`${academicText('Delete module')} ${moduleLabel(module) || index + 1}`} onPress={onRemove}>{academicText('Delete module')}</Button>
        <Button type="submit" icon={<Check size={16} />} isPending={saving}>Done</Button>
      </div>
    </form>}
  </section>;
}
