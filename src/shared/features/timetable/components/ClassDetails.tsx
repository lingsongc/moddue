// Details of one timetable class, opened from the grid: a dialog in the web view and a bottom sheet in the app view.
// Edit opens the class's module in the Manual timetable editor; Delete asks first, then removes the class.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { BottomSheet } from '../../../components/BottomSheet/BottomSheet';
import { ConfirmationDialog, Dialog } from '../../../components/Dialog/Dialog';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { Editable } from '../../academic/data-access/academicRepository';
import type { SlotRecord } from '../../academic/domain/academicRecords';
import { formatMinutes, moduleLabel, weekdayLabel, weeksLabel, type ModuleDraft, type SessionDraft } from '../timetableDraft';
import styles from './ClassDetails.module.css';

export type SelectedClass = { slot: Editable<SlotRecord>; session: SessionDraft; module: ModuleDraft; timezone: string };
type ClassDetailsProps = {
  selected: SelectedClass | null;
  presentation: 'dialog' | 'sheet';
  onClose(): void;
  onEdit(moduleId: string): void;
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
    if (selected.session.id !== shown?.session.id) setError(false);
    setShown(selected);
  }
  if (!shown) return null;

  const { session, module, timezone } = shown;
  const label = moduleLabel(module);
  const when = `${weekdayLabel(session.day)}, ${formatMinutes(session.start)}–${formatMinutes(session.end)}`;
  const description = [label, session.type].filter(Boolean).join(' ');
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
      {weeksLabel(session.weeks) && <><dt>Repeats</dt><dd>{weeksLabel(session.weeks)}</dd></>}
      {session.type && <><dt>Type</dt><dd>{session.type}</dd></>}
      {session.location && <><dt>Location</dt><dd>{session.location}</dd></>}
      {session.group && <><dt>Group</dt><dd>{session.group}</dd></>}
      {timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone && <><dt>Timezone</dt><dd>{timezone}</dd></>}
    </dl>
    {error && <InlineNotice tone="error" announcement="assertive">{deleteError}</InlineNotice>}
  </div>;
  const footer = <>
    <Button variant="outline" color="var(--error)" isPending={deleting} onPress={() => setConfirming(true)}>Delete</Button>
    <Button onPress={() => onEdit(module.id)}>Edit</Button>
  </>;
  const open = selected !== null;
  const openChange = (next: boolean) => { if (!next) onClose(); };

  return <>
    {presentation === 'dialog'
      ? <Dialog isOpen={open} onOpenChange={openChange} title={label} footer={footer}>{content}</Dialog>
      : <BottomSheet isOpen={open} onOpenChange={openChange} title={label} footer={footer}>{content}</BottomSheet>}
    <ConfirmationDialog isOpen={confirming} onOpenChange={setConfirming} title="Delete this class?" confirmLabel="Delete" isDestructive
      onConfirm={() => void remove()}>
      {description} on {when} is removed from your timetable.
    </ConfirmationDialog>
  </>;
}
