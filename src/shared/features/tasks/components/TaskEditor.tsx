// The open task's edit form: a dialog in the web view, or a page in the app view whose shell offers Cancel.
import { useEffect, useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import type { EditableTask } from '../data-access/taskRepository';
import type { ViewTaskActions } from '../useTaskActions';
import { TaskForm } from './TaskForm';
import { TaskFormActions } from './TaskFormActions';
import { TaskFormDialog } from './TaskFormDialog';
import styles from './TaskFormPresentation.module.css';

export type TaskEditorState = { cancel(): void };
type TaskEditorProps = { actions: ViewTaskActions; presentation: Presentation; onEditingChange?(editor: TaskEditorState | null): void };

export function TaskEditor({ actions, presentation, onEditingChange }: TaskEditorProps) {
  const { editing, cancelEdit, editSaved } = actions;
  const open = editing !== null;
  useEffect(() => {
    if (!open) return;
    onEditingChange?.({ cancel: cancelEdit });
    return () => onEditingChange?.(null);
  }, [open, cancelEdit, onEditingChange]);
  if (!editing) return null;
  return presentation === 'sheet' ? <TaskEditPage key={editing.record.id} editing={editing} onSaved={() => editSaved(editing)} />
    : <TaskFormDialog key={editing.record.id} isOpen editing={editing} onClose={cancelEdit} onSaved={() => editSaved(editing)} />;
}

function TaskEditPage({ editing, onSaved }: { editing: EditableTask; onSaved(): void }) {
  const [saving, setSaving] = useState(false);
  return <section className={styles.page} aria-label="Edit task">
    <TaskForm editing={editing} onSavingChange={setSaving} onSaved={onSaved}>
      <TaskFormActions label="Save task" saving={saving} />
    </TaskForm>
  </section>;
}
