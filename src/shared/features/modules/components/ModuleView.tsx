// Module page content: a band in the module's colour holding its code and title as the page heading, with Edit, then
// its classes and its tasks and events. Edit opens a dialog in the web view and a bottom sheet in the app view to change the code, title and
// colour; classes are changed in the Manual timetable editor.
import { useEffect, useId, useRef, useState } from 'react';
import { Plus, SquarePen } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { Editable } from '../../academic/data-access/academicRepository';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { ClassSummary, ModuleColourField } from '../../timetable/components/ModuleParts';
import { moduleColourValue, moduleError, usesModuleCodes, type ModuleDraft } from '../../timetable/timetableDraft';
import { recordToModule, slotToSession, withModuleDetails } from '../../timetable/timetableRecords';
import styles from './ModuleView.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { ModulePage, type ModulePageEntries } from './ModulePage';

type ModuleViewProps = Omit<ModulePageEntries, 'onAdd'> & {
  moduleId: string | undefined;
  onAddEntry(moduleId: string): void;
  onEditClasses: (moduleId: string) => void;
  onOpenModules: () => void;
};

export function ModuleView({ moduleId, presentation, onAddEntry, onEditingChange, onEditClasses, onOpenModules, className }: ModuleViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const [editing, setEditing] = useState(false);
  // Each opening of Edit starts from the saved module; the editor stays mounted while it animates closed.
  const [editSession, setEditSession] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const saved = timetable.status === 'loaded' ? timetable.saved : null;
  const module = saved?.modules.find(item => item.record.id === moduleId);

  // The heading names the module, so focus moves to it once the module loads, as it does to other pages' headings.
  useEffect(() => {
    if (module) heading.current?.focus();
  }, [module?.record.id]);

  if (timetable.status === 'loading') return <p role="status">{academicText('Loading module…')}</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">{academicText('Couldn’t open this module on this device. Reload to try again.')}</InlineNotice>;
  if (!saved || !module) return <div className={styles.missing}>
    <InlineNotice tone="info">{academicText('This module isn’t in the open Handbook.')}</InlineNotice>
    <div><Button onPress={onOpenModules}>{academicText('Show modules')}</Button></div>
  </div>;

  const { code, name, colour } = module.record;
  const classes = saved.slots.filter(slot => slot.record.moduleId === module.record.id).map(slot => slotToSession(slot.record));
  return <ModulePage className={className} moduleId={module.record.id} presentation={presentation} onAdd={() => onAddEntry(module.record.id)} onEditingChange={onEditingChange}
    band={<header className={styles.band} style={{ background: moduleColourValue(colour) }}>
      <h1 ref={heading} tabIndex={-1}>{code ?? name}</h1>
      <Button variant="plain" color="var(--on-module)" icon={<SquarePen />} onPress={() => { setEditSession(session => session + 1); setEditing(true); }}>Edit</Button>
      {code && name && <p>{name}</p>}
    </header>}>
    <section className={styles.section} aria-labelledby="module-classes">
      <div className={styles.entriesHeading}>
        <h2 id="module-classes">Classes</h2>
        <Button variant="tonal" icon={classes.length ? <SquarePen /> : <Plus />} onPress={() => onEditClasses(module.record.id)}>
          {classes.length ? 'Edit classes' : 'Add class'}
        </Button>
      </div>
      {classes.length ? <ClassSummary classes={classes} /> : <p className={styles.empty}>No classes yet.</p>}
    </section>
    <ModuleEditor key={editSession} isOpen={editing} presentation={presentation} module={module}
      modules={saved.modules.map(item => recordToModule(item.record))} usesCodes={usesModuleCodes(saved.handbook.educationLevel)}
      onClose={() => setEditing(false)} />
  </ModulePage>;
}

function ModuleEditor({ isOpen, presentation, module, modules, usesCodes, onClose }: {
  isOpen: boolean;
  presentation: Presentation;
  module: Editable<ModuleRecord>;
  modules: ModuleDraft[];
  usesCodes: boolean;
  onClose(): void;
}) {
  const academicText = useAcademicTerminology();
  const [draft, setDraft] = useState(() => recordToModule(module.record));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const change = (update: Partial<ModuleDraft>) => setDraft(current => ({ ...current, ...update }));

  const save = async () => {
    const problem = moduleError(draft, modules, usesCodes);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError(null);
    try {
      await academicRepository.saveModule({ module: { ...module, record: withModuleDetails(module.record, draft) }, slots: [], removedSlots: [] });
      onClose();
    } catch {
      setError('Couldn’t save this module. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const content = <form id={formId} className={styles.editor} onSubmit={event => { event.preventDefault(); void save(); }}>
    {error && <InlineNotice tone="error" announcement="assertive">{academicText(error)}</InlineNotice>}
    {usesCodes && <TextField label={academicText('Module Code')} value={draft.code} onChange={code => change({ code })} />}
    <TextField label={academicText('Module Title')} isRequired={!usesCodes} value={draft.title} onChange={title => change({ title })} />
    {draft.colour !== null && <ModuleColourField value={draft.colour} onChange={colour => change({ colour })} />}
  </form>;
  const footer = <>
    <Button variant="plain" onPress={onClose}>Cancel</Button>
    <Button type="submit" form={formId} isPending={saving}>Save</Button>
  </>;
  const openChange = (open: boolean) => { if (!open) onClose(); };

  return <DialogOrSheet presentation={presentation} isOpen={isOpen} onOpenChange={openChange} title={academicText('Edit module')} footer={footer}>{content}</DialogOrSheet>;
}
