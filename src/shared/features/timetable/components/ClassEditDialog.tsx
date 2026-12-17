// Edit one class from the timetable grid: a dialog in the web view and a bottom sheet in the app view with the class's day,
// repeats, times, place, type and group. Save checks and stores the class; a class running past midnight is one class here.
import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ClassToEdit } from '../classEdit';
import { moduleLabel, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import { ClassFieldsBody } from './ClassFieldsBody';
import styles from './ClassEditDialog.module.css';

export type EditingClass = ClassToEdit & { module: ModuleDraft };
type ClassEditDialogProps = {
  editing: EditingClass | null;
  classTypes: string[];
  weekCount: number;
  presentation: Presentation;
  onClose(): void;
  /** Resolves to what is wrong with the class, or null once it is saved. */
  onSave(session: SessionDraft): Promise<string | null>;
};

export function ClassEditDialog({ editing, classTypes, weekCount, presentation, onClose, onSave }: ClassEditDialogProps) {
  // The last class shown stays rendered while the dialog animates closed; each opening starts from the stored class.
  const [shown, setShown] = useState<{ value: EditingClass; opening: number } | null>(null);
  if (editing && editing !== shown?.value) setShown({ value: editing, opening: (shown?.opening ?? 0) + 1 });
  if (!shown) return null;
  return <ClassEditForm key={shown.opening} editing={shown.value} isOpen={editing !== null} classTypes={classTypes} weekCount={weekCount}
    presentation={presentation} onClose={onClose} onSave={onSave} />;
}

function ClassEditForm({ editing, isOpen, classTypes, weekCount, presentation, onClose, onSave }: ClassEditDialogProps & { editing: EditingClass; isOpen: boolean }) {
  const formId = useId();
  const [draft, setDraft] = useState(editing.session);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setProblem(null);
    const error = await onSave(draft);
    setSaving(false);
    if (error) setProblem(error);
    else onClose();
  };
  const footer = <>
    <Button variant="plain" isDisabled={saving} onPress={onClose}>Cancel</Button>
    <Button type="submit" form={formId} isPending={saving}>Save</Button>
  </>;
  return <DialogOrSheet presentation={presentation} isOpen={isOpen} onOpenChange={open => { if (!open && !saving) onClose(); }}
    title={moduleLabel(editing.module)} footer={footer}>
    <form id={formId} className={styles.form} onSubmit={submit}>
      {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      <ClassFieldsBody value={draft} classTypes={classTypes} weekCount={weekCount} onChange={change => setDraft(current => ({ ...current, ...change }))} />
    </form>
  </DialogOrSheet>;
}
