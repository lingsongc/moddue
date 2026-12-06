// App view Add task page: the shared task form with its own Add task button.
import { useState } from 'react';
import { Button } from '../../../shared/components/Button/Button';
import { TaskForm } from '../../../shared/features/tasks/components/TaskForm';
import type { TaskRecord } from '../../../shared/features/tasks/domain/task';
import styles from './AddTaskPage.module.css';

export function AddTaskPage({ onSaved }: { onSaved(task: TaskRecord): void }) {
  const [saving, setSaving] = useState(false);
  return <TaskForm onSaved={onSaved} onSavingChange={setSaving}>
    <div className={styles.actions}>
      <Button type="submit" expandTouchTarget isPending={saving}>Add task</Button>
    </div>
  </TaskForm>;
}
