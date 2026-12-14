// Saving a task or event form: stable IDs for retries, only the changed fields of an edit, and the failure to show.
import { useRef, useState } from 'react';
import { ModuleDeletedError, RecordDeletedError } from '../../sync/liveRecords';
import { useAcademicTerminology } from '../handbooks/academicTerminology';
import type { EntryKind } from '../tasks/taskActions';

type EntryWrites<Draft, Saved> = {
  create(id: string, draft: Draft): Promise<Saved>;
  change(fields: Record<string, unknown>, requestId: string): Promise<Saved>;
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
  async function save<Draft extends object, Saved extends object>(draft: Draft, edited: Saved | undefined, writes: EntryWrites<Draft, Saved>): Promise<Saved | null> {
    const draftKey = JSON.stringify(draft);
    const id = attemptIds.current.get(draftKey) ?? crypto.randomUUID();
    attemptIds.current.set(draftKey, id);
    saving.current = true;
    onSavingChange?.(true);
    try {
      if (!edited) return await writes.create(id, draft);
      const fields = Object.fromEntries(Object.entries(draft)
        .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(edited[key as keyof Saved] ?? null)));
      return Object.keys(fields).length ? await writes.change(fields, id) : edited;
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
