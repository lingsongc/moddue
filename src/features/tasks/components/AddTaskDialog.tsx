import type { ReactNode } from 'react';
import { Button } from '../../../components/Button/Button';
import { Dialog } from '../../../components/Dialog/Dialog';
import styles from './AddTaskDialog.module.css';

type AddTaskDialogProps = { formId: string; saving?: boolean; onClose(): void; children: ReactNode };

export function AddTaskDialog({ formId, saving = false, onClose, children }: AddTaskDialogProps) {
  return <Dialog isOpen onOpenChange={open => { if (!open) onClose(); }} title="Add task" size="large" showCloseButton={false}
    footer={<>
      <Button variant="text" onPress={onClose}>Cancel</Button>
      <Button type="submit" form={formId} isPending={saving}>Add task</Button>
    </>}>
    <div className={styles.formSurface}>{children}</div>
  </Dialog>;
}
