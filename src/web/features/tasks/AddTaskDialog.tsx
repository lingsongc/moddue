// Web view Add task dialog: the shared task form with Cancel and Add task in the dialog footer.
import { TaskFormDialog } from '../../../shared/features/tasks/components/TaskFormDialog';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';

type AddTaskDialogProps = { isOpen: boolean; onClose(): void; onExited?(): void; onSaved(task: TaskRecord): void };

export function AddTaskDialog({ isOpen, onClose, onExited, onSaved }: AddTaskDialogProps) {
  return <TaskFormDialog isOpen={isOpen} onClose={onClose} onExited={onExited} onSaved={onSaved} />;
}
