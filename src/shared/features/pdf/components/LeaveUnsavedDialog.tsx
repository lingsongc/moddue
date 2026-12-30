// Asks before the PDF viewer closes with annotations that couldn't be saved.
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';

type LeaveUnsavedDialogProps = { presentation: Presentation; isOpen: boolean; onStay(): void; onLeave(): void };

export function LeaveUnsavedDialog({ presentation, isOpen, onStay, onLeave }: LeaveUnsavedDialogProps) {
  return <DialogOrSheet presentation={presentation} isOpen={isOpen} title="Close without saving?" onOpenChange={open => { if (!open) onStay(); }}
    footer={<>
      <Button variant="plain" onPress={onLeave}>Close without saving</Button>
      <Button onPress={onStay}>Keep open</Button>
    </>}>
    <p>Some annotations aren’t saved on this device. Closing this PDF loses them.</p>
  </DialogOrSheet>;
}
