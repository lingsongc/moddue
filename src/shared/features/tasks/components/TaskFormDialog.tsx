// Shared capture and edit dialog, keeping the form size, surface and footer consistent.
import { useId, useState } from 'react';
import { Dialog } from '../../../components/Dialog/Dialog';
import type { EditableTask } from '../data-access/taskRepository';
import type { TaskRecord } from '../domain/task';
import { TaskForm } from './TaskForm';
import { TaskFormActions } from './TaskFormActions';
import styles from './TaskFormPresentation.module.css';

type TaskFormDialogProps = {
  isOpen: boolean;
  editing?: EditableTask;
  onClose(): void;
  onExited?(): void;
  onSaved(task: TaskRecord): void;
};

export function TaskFormDialog({ isOpen, editing, onClose, onExited, onSaved }: TaskFormDialogProps) {
  const formId = useId();
  const [saving, setSaving] = useState(false);
  return <Dialog isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} onExited={onExited}
    title={editing ? 'Edit task' : 'Add task'} size="large" showCloseButton={false}
    footer={<TaskFormActions label={editing ? 'Save task' : 'Add task'} formId={formId} saving={saving} onCancel={onClose} />}>
    <div className={styles.dialogSurface}><TaskForm id={formId} editing={editing} onSaved={onSaved} onSavingChange={setSaving} /></div>
  </Dialog>;
}
