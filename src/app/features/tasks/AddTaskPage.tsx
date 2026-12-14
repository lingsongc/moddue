// App view page for adding a task or event: the shared form with its own submit button, on the date the calendar asked for or in the
// module whose page opened it.
import { useState } from 'react';
import { EntryForm } from '../../../shared/features/entries/components/EntryForm';
import { TaskFormActions } from '../../../shared/features/tasks/components/TaskFormActions';
import { requestedEntryDate, requestedModuleId } from '../../../shared/shell/navigation';
import type { EntryKind, SavedEntry } from '../../../shared/features/entries/taskActions';

type AddTaskPageProps = { kind: EntryKind; onKindChange(kind: EntryKind): void; onSaved(entry: SavedEntry): void };

export function AddTaskPage({ kind, onKindChange, onSaved }: AddTaskPageProps) {
  const [initialDate] = useState(requestedEntryDate);
  const [initialModuleId] = useState(requestedModuleId);
  const [saving, setSaving] = useState(false);
  return <EntryForm kind={kind} onKindChange={onKindChange} initialDate={initialDate} initialModuleId={initialModuleId} onSaved={onSaved} onSavingChange={setSaving}>
    <TaskFormActions label={`Add ${kind}`} saving={saving} />
  </EntryForm>;
}
