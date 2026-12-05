// Desktop dialog wrapper for the Add task form.
import type { ReactNode } from 'react';
import { Button } from '../../../components/Button/Button';
import { Dialog } from '../../../components/Dialog/Dialog';
import styles from './AddTaskDialog.module.css';

type AddTaskDialogProps = { formId: string; isOpen: boolean; saving?: boolean; onClose(): void; onExited?(): void; children: ReactNode };

export function AddTaskDialog({ formId, isOpen, saving = false, onClose, onExited, children }: AddTaskDialogProps) {
  return <Dialog isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} onExited={onExited} title="Add task" size="large" showCloseButton={false}
    footer={<>
      <Button variant="text" onPress={onClose}>Cancel</Button>
      <Button type="submit" form={formId} isPending={saving}>Add task</Button>
    </>}>
    <div className={styles.formSurface}>{children}</div>
  </Dialog>;
}
