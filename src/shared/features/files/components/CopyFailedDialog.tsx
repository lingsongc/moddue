// Says a copy with annotations couldn't be made, and offers one without them instead.
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';

type CopyFailedDialogProps = {
  presentation: Presentation;
  name: string;
  isLocked: boolean;
  /** Other files are waiting behind this one. */
  hasMore: boolean;
  onLeaveOut(): void;
  onSkip(): void;
  onCancel(): void;
};

export function CopyFailedDialog({ presentation, name, isLocked, hasMore, onLeaveOut, onSkip, onCancel }: CopyFailedDialogProps) {
  return <DialogOrSheet presentation={presentation} isOpen title={isLocked ? 'Password needed' : 'Couldn’t add the annotations'}
    onOpenChange={open => { if (!open) onCancel(); }}
    footer={<>
      <Button variant="plain" onPress={hasMore ? onSkip : onCancel}>{hasMore ? 'Skip this file' : 'Cancel'}</Button>
      <Button onPress={onLeaveOut}>Leave out annotations</Button>
    </>}>
    <p>{isLocked
      ? `${name} is protected with a password. To get it with its annotations, open it, enter the password and use the menu there.`
      : `A copy of ${name} with its annotations couldn’t be made. You can still get it without them.`}</p>
  </DialogOrSheet>;
}
