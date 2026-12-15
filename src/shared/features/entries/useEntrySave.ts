// Saving a task or event form: stable IDs for retries, only the changed fields of an edit, and the failure to show.
import { useRef, useState } from 'react';
import { ModuleDeletedError, RecordDeletedError } from '../../sync/liveRecords';
import { useAcademicTerminology } from '../handbooks/academicTerminology';
import type { EntryKind } from './taskActions';

type EntryWrites<Draft, Saved, Editing> = {
  create(id: string, draft: Draft): Promise<Saved>;
  change(editing: Editing, fields: Record<string, unknown>, requestId: string): Promise<Saved>;
};

/** What a form says when its save fails, while the draft stays open. */
export function entrySaveFailure(error: unknown, kind: EntryKind): string {
  if (error instanceof ModuleDeletedError) return 'This module was deleted. Choose another module.';
  if (error instanceof RecordDeletedError) return `This ${kind} was deleted, so your changes can’t be saved. Copy anything you want to keep.`;
  return `Couldn’t save on this device. Your ${kind} is still here. Check available storage and try again.`;
}

export function useEntrySave(kind: EntryKind, onSavingChange?: (saving: boolean) => void) {
  const academicText = useAcademicTerminology();
  const [failure, setFailure] = useState<string | null>(null);
  const saving = useRef(false);
  // Each distinct draft keeps one ID for this form, so retrying after an unclear failure
  // never creates a duplicate, even when an edit was undone in between.
  const attemptIds = useRef(new Map<string, string>());

  // Resolves to the saved record, or null after a failure, which is shown while the draft stays.
  async function save<Draft extends object, Saved extends object, Editing extends { record: Saved }>(
    draft: Draft, editing: Editing | undefined, writes: EntryWrites<Draft, Saved, Editing>): Promise<Saved | null> {
    const draftKey = JSON.stringify(draft);
    const id = attemptIds.current.get(draftKey) ?? crypto.randomUUID();
    attemptIds.current.set(draftKey, id);
    saving.current = true;
    onSavingChange?.(true);
    try {
      if (!editing) return await writes.create(id, draft);
      const edited = editing.record;
      const fields = Object.fromEntries(Object.entries(draft)
        .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(edited[key as keyof Saved] ?? null)));
      return Object.keys(fields).length ? await writes.change(editing, fields, id) : edited;
    } catch (error) {
      setFailure(error instanceof ModuleDeletedError ? academicText(entrySaveFailure(error, kind)) : entrySaveFailure(error, kind));
      return null;
    } finally {
      saving.current = false;
      onSavingChange?.(false);
    }
  }

  return { failure, clearFailure: () => setFailure(null), isSaving: () => saving.current, save };
}
