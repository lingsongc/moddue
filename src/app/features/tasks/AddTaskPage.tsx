// App view page for adding a task or event: the shared form with its own submit button.
import { useState } from 'react';
import { EntryForm } from '../../../shared/features/entries/components/EntryForm';
import { TaskFormActions } from '../../../shared/features/tasks/components/TaskFormActions';
import type { EntryKind, SavedEntry } from '../../../shared/features/tasks/taskActions';

type AddTaskPageProps = { kind: EntryKind; onKindChange(kind: EntryKind): void; onSaved(entry: SavedEntry): void };

export function AddTaskPage({ kind, onKindChange, onSaved }: AddTaskPageProps) {
  const [saving, setSaving] = useState(false);
  return <EntryForm kind={kind} onKindChange={onKindChange} onSaved={onSaved} onSavingChange={setSaving}>
    <TaskFormActions label={`Add ${kind}`} saving={saving} />
  </EntryForm>;
}
