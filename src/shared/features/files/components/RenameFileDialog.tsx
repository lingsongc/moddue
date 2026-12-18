// Renames a file in a dialog (web view) or bottom sheet (app view); a blank name is refused and a failed save keeps the draft.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { attachmentRepository } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';

export function RenameFileDialog({ presentation, file, onClose }: { presentation: Presentation; file: ListedFile; onClose(): void }) {
  const [name, setName] = useState(file.attachment.filename);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // One request ID per dialog, so retrying an unchanged rename never applies it twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const save = async () => {
    if (!name.trim()) { setError('Enter a file name.'); return; }
    setSaving(true);
    try {
      await attachmentRepository.rename(file.attachment.id, name, requestId);
      onClose();
    } catch {
      setError('Couldn’t rename this file. Try again.');
      setSaving(false);
    }
  };
  return <DialogOrSheet presentation={presentation} isOpen title="Rename file" onOpenChange={open => { if (!open) onClose(); }}
    footer={<>
      <Button variant="plain" isDisabled={saving} onPress={onClose}>Cancel</Button>
      <Button isPending={saving} onPress={() => { void save(); }}>Save</Button>
    </>}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <TextField label="File name" autoFocus value={name} errorMessage={error ?? undefined} isInvalid={error !== null}
        onChange={text => { setName(text); setError(null); }} />
    </form>
  </DialogOrSheet>;
}
