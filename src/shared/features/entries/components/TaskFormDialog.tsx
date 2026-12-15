// Dialog for adding or editing a task or event, keeping the form size, surface and footer consistent.
import { useId, useState } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { Dialog } from '../../../components/Dialog/Dialog';
import { EntryForm } from './EntryForm';
import type { EditableEntry, EntryKind, SavedEntry } from '../taskActions';
import { TaskFormActions } from '../../tasks/components/TaskFormActions';
import styles from '../../tasks/components/TaskFormPresentation.module.css';

type TaskFormDialogProps = {
  isOpen: boolean;
  editing?: EditableEntry;
  initialDate?: CalendarDate;
  initialModuleId?: string;
  onClose(): void;
  onExited?(): void;
  onSaved(entry: SavedEntry): void;
};

export function TaskFormDialog({ isOpen, editing, initialDate, initialModuleId, onClose, onExited, onSaved }: TaskFormDialogProps) {
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<EntryKind>(editing?.kind ?? 'task');
  return <Dialog isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} onExited={onExited}
    title={`${editing ? 'Edit' : 'Add'} ${kind}`} size="large" showCloseButton={false}
    footer={<TaskFormActions label={`${editing ? 'Save' : 'Add'} ${kind}`} formId={formId} saving={saving} onCancel={onClose} />}>
    <div className={styles.dialogSurface}><EntryForm id={formId} kind={kind} onKindChange={setKind} editing={editing} initialDate={initialDate} initialModuleId={initialModuleId} onSaved={onSaved} onSavingChange={setSaving} /></div>
  </Dialog>;
}
