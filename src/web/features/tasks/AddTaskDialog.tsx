// Web view Add task dialog: the shared task form with Cancel and Add task in the dialog footer.
import { useState } from 'react';
import { Button } from '../../../shared/components/Button/Button';
import { Dialog } from '../../../shared/components/Dialog/Dialog';
import { TaskForm } from '../../../shared/features/tasks/components/TaskForm';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';
import styles from './AddTaskDialog.module.css';

const formId = 'add-task-form';

type AddTaskDialogProps = { isOpen: boolean; onClose(): void; onExited?(): void; onSaved(task: TaskRecord): void };

export function AddTaskDialog({ isOpen, onClose, onExited, onSaved }: AddTaskDialogProps) {
  const [saving, setSaving] = useState(false);
  return <Dialog isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} onExited={onExited} title="Add task" size="large" showCloseButton={false}
    footer={<>
      <Button variant="plain" onPress={onClose}>Cancel</Button>
      <Button type="submit" form={formId} isPending={saving}>Add task</Button>
    </>}>
    <div className={styles.formSurface}><TaskForm id={formId} onSaved={onSaved} onSavingChange={setSaving} /></div>
  </Dialog>;
}
