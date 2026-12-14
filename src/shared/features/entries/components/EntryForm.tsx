// The form for adding a task or event, chosen with the Type field, or for editing one. The shared fields survive changing the choice.
import { useState, type ReactNode } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { EventForm } from '../../events/components/EventForm';
import { TaskForm } from '../../tasks/components/TaskForm';
import type { EditableEntry, EntryKind, SavedEntry } from '../../tasks/taskActions';
import { useEntryFields } from './EntryFields';

type EntryFormProps = {
  id?: string;
  kind: EntryKind;
  /** Offers Event as a type while adding; an edited entry keeps its kind. */
  onKindChange?(kind: EntryKind): void;
  editing?: EditableEntry;
  initialDate?: CalendarDate;
  initialModuleId?: string;
  onSaved(entry: SavedEntry): void;
  onSavingChange?(saving: boolean): void;
  children?: ReactNode;
};

export function EntryForm({ kind, onKindChange, editing, initialModuleId, onSaved, onSavingChange, ...form }: EntryFormProps) {
  const fields = useEntryFields(editing?.item.record ?? { title: '', moduleId: initialModuleId ?? null });
  const [saving, setSaving] = useState(false);
  // Changing the kind swaps the form, so the new one takes focus back to its Type field.
  const [kindChanged, setKindChanged] = useState(false);
  const shared = { ...form, fields, onSavingChange: (value: boolean) => { setSaving(value); onSavingChange?.(value); },
    onKindChange: onKindChange && !editing ? (value: EntryKind) => { setKindChanged(true); onKindChange(value); } : undefined,
    typeField: { isDisabled: saving, autoFocus: kindChanged } };
  return kind === 'event'
    ? <EventForm {...shared} editing={editing?.kind === 'event' ? editing.item : undefined} onSaved={record => onSaved({ kind: 'event', record })} />
    : <TaskForm {...shared} editing={editing?.kind === 'task' ? editing.item : undefined} onSaved={record => onSaved({ kind: 'task', record })} />;
}
