// App view Add task page: the shared task form with its own Add task button.
import { useState } from 'react';
import { TaskFormActions } from '../../../shared/features/tasks/components/TaskFormActions';
import { TaskForm } from '../../../shared/features/tasks/components/TaskForm';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';

export function AddTaskPage({ onSaved }: { onSaved(task: TaskRecord): void }) {
  const [saving, setSaving] = useState(false);
  return <TaskForm onSaved={onSaved} onSavingChange={setSaving}>
    <TaskFormActions label="Add task" saving={saving} />
  </TaskForm>;
}
