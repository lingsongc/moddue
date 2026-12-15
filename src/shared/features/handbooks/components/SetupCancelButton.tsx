// Cancel for a New Handbook: leaves straight away, or first asks to discard the draft once the user has changed it.
// Leaving removes any draft kept on this device.
import { useState } from 'react';
import { X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { ConfirmationDialog } from '../../../components/Dialog/Dialog';
import { academicRepository } from '../../academic/data-access/academicStore';

export function SetupCancelButton({ started, onCancel }: { started: boolean; onCancel: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const leave = () => {
    void academicRepository.clearSetupDraft().catch(() => undefined);
    onCancel();
  };
  return <>
    <Button variant="plain" icon={<X size={16} />} onPress={() => started ? setConfirming(true) : leave()}>Cancel</Button>
    <ConfirmationDialog isOpen={confirming} onOpenChange={setConfirming} title="Discard this Handbook?" confirmLabel="Discard"
      cancelLabel="Keep editing" isDestructive onConfirm={leave}>
      Your changes to this Handbook won’t be saved.
    </ConfirmationDialog>
  </>;
}
