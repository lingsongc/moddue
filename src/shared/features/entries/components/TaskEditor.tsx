// The open task's or event's edit form: a dialog in the web view, or a page in the app view whose shell offers Cancel.
import { useEffect, useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { EntryForm } from './EntryForm';
import type { EditableEntry, EntryKind } from '../taskActions';
import type { ViewTaskActions } from '../useTaskActions';
import { TaskFormActions } from '../../tasks/components/TaskFormActions';
import { TaskFormDialog } from './TaskFormDialog';
import styles from '../../tasks/components/TaskFormPresentation.module.css';

export type TaskEditorState = { kind: EntryKind; cancel(): void };
type TaskEditorProps = { actions: ViewTaskActions; presentation: Presentation; onEditingChange?(editor: TaskEditorState | null): void };

export function TaskEditor({ actions, presentation, onEditingChange }: TaskEditorProps) {
  const { editing, cancelEdit, editSaved } = actions;
  const kind = editing?.kind;
  useEffect(() => {
    if (!kind) return;
    onEditingChange?.({ kind, cancel: cancelEdit });
    return () => onEditingChange?.(null);
  }, [kind, cancelEdit, onEditingChange]);
  if (!editing) return null;
  return presentation === 'sheet' ? <TaskEditPage key={editing.item.record.id} editing={editing} onSaved={() => editSaved(editing)} />
    : <TaskFormDialog key={editing.item.record.id} isOpen editing={editing} onClose={cancelEdit} onSaved={() => editSaved(editing)} />;
}

function TaskEditPage({ editing, onSaved }: { editing: EditableEntry; onSaved(): void }) {
  const [saving, setSaving] = useState(false);
  return <section className={styles.page} aria-label={`Edit ${editing.kind}`}>
    <EntryForm kind={editing.kind} editing={editing} onSavingChange={setSaving} onSaved={onSaved}>
      <TaskFormActions label={`Save ${editing.kind}`} saving={saving} />
    </EntryForm>
  </section>;
}
