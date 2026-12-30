// Details of one timetable class, opened from the grid: a dialog in the web view and a bottom sheet in the app view.
// Edit opens the class's edit dialog; Delete asks first, then removes the class.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { ConfirmationDialog } from '../../../components/Dialog/Dialog';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { Editable } from '../../academic/data-access/academicRepository';
import type { SlotRecord } from '../../academic/domain/academicRecords';
import { formatMinutes, moduleLabel, weekdayLabel, weeksLabel, type ModuleDraft, type ClassDraft } from '../timetableDraft';
import styles from './ClassDetails.module.css';

export type SelectedClass = { slot: Editable<SlotRecord>; classDraft: ClassDraft; module: ModuleDraft; timezone: string };
type ClassDetailsProps = {
  selected: SelectedClass | null;
  presentation: Presentation;
  onClose(): void;
  onEdit(): void;
  onDelete(slot: Editable<SlotRecord>): Promise<void>;
};

const deleteError = 'Couldn’t delete this class on this device. Check available storage and try again.';

export function ClassDetails({ selected, presentation, onClose, onEdit, onDelete }: ClassDetailsProps) {
  // The last class shown stays rendered while the dialog or sheet animates closed.
  const [shown, setShown] = useState(selected);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(false);
  if (selected && selected !== shown) {
    if (selected.classDraft.id !== shown?.classDraft.id) setError(false);
    setShown(selected);
  }
  if (!shown) return null;

  const { classDraft, module, timezone } = shown;
  const label = moduleLabel(module);
  const when = `${weekdayLabel(classDraft.day)}, ${formatMinutes(classDraft.start)}–${formatMinutes(classDraft.end)}`;
  const description = [label, classDraft.type].filter(Boolean).join(' ');
  const remove = async () => {
    // The class was removed meanwhile, by a sync or another tab.
    if (!selected) { onClose(); return; }
    setDeleting(true);
    try {
      await onDelete(selected.slot);
      onClose();
    } catch {
      setError(true);
    } finally {
      setDeleting(false);
    }
  };
  const content = <div className={styles.details}>
    {module.code && module.title && <p className={styles.moduleTitle}>{module.title}</p>}
    <dl className={styles.facts}>
      <dt>When</dt><dd>{when}</dd>
      {weeksLabel(classDraft.weeks) && <><dt>Repeats</dt><dd>{weeksLabel(classDraft.weeks)}</dd></>}
      {classDraft.type && <><dt>Type</dt><dd>{classDraft.type}</dd></>}
      {classDraft.location && <><dt>Location</dt><dd>{classDraft.location}</dd></>}
      {classDraft.group && <><dt>Group</dt><dd>{classDraft.group}</dd></>}
      {timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone && <><dt>Timezone</dt><dd>{timezone}</dd></>}
    </dl>
    {error && <InlineNotice tone="error" announcement="assertive">{deleteError}</InlineNotice>}
  </div>;
  const footer = <>
    <Button variant="plain" color="var(--error)" isPending={deleting} onPress={() => setConfirming(true)}>Delete</Button>
    <Button onPress={onEdit}>Edit</Button>
  </>;
  const open = selected !== null;
  const openChange = (next: boolean) => { if (!next) onClose(); };

  return <>
    <DialogOrSheet presentation={presentation} isOpen={open} onOpenChange={openChange} title={label} footer={footer}>{content}</DialogOrSheet>
    <ConfirmationDialog isOpen={confirming} onOpenChange={setConfirming} title="Delete this class?" confirmLabel="Delete" isDestructive
      onConfirm={() => void remove()}>
      {description} on {when} is removed from your timetable.
    </ConfirmationDialog>
  </>;
}
