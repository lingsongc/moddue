// Asks for a name in a dialog (web view) or bottom sheet (app view): naming a new folder, or renaming a folder, note or
// file, or another short answer such as a page number. A blank name is refused unless it is optional, and a failed save
// keeps the draft.
import { useState } from 'react';
import { Button } from '../Button/Button';
import { TextField } from '../Fields/TextField';
import { DialogOrSheet, type Presentation } from './DialogOrSheet';

type NameDialogProps = {
  presentation: Presentation;
  title: string;
  label: string;
  initialName?: string;
  inputMode?: 'text' | 'numeric';
  saveLabel?: string;
  /** The name can be cleared. */
  isOptional?: boolean;
  /** Shown when onSave fails, unless problemOf has something more exact. */
  failure: string;
  problemOf?(error: unknown): string | null;
  onSave(name: string): Promise<void>;
  onClose(): void;
};

export function NameDialog({ presentation, title, label, initialName = '', inputMode, saveLabel = 'Save', isOptional = false, failure, problemOf, onSave, onClose }: NameDialogProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    if (!isOptional && !name.trim()) { setError(`Enter a ${label.toLowerCase()}.`); return; }
    setSaving(true);
    try {
      await onSave(name.trim());
      onClose();
    } catch (reason) {
      setError(problemOf?.(reason) ?? failure);
      setSaving(false);
    }
  };
  return <DialogOrSheet presentation={presentation} isOpen title={title} onOpenChange={open => { if (!open) onClose(); }}
    footer={<>
      <Button variant="plain" isDisabled={saving} onPress={onClose}>Cancel</Button>
      <Button isPending={saving} onPress={() => { void save(); }}>{saveLabel}</Button>
    </>}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <TextField label={label} isRequired={!isOptional} autoFocus inputMode={inputMode} value={name} errorMessage={error ?? undefined} isInvalid={error !== null}
        onChange={text => { setName(text); setError(null); }} />
    </form>
  </DialogOrSheet>;
}
