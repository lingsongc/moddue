// Offers to allow Drive files when a save or an add needs them, keeping Google connected. A refusal is explained in place.
import { useRef, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import type { FileAccessAnswer } from '../../../sync/google/accountConnection';
import type { DriveAction } from '../transfers/driveActions';

type FileAccessDialogProps = {
  presentation: Presentation;
  /** What the user was doing, or null while closed. */
  action: DriveAction | null;
  allow(): Promise<FileAccessAnswer>;
  onClose(): void;
};

export function FileAccessDialog({ presentation, action, allow, onClose }: FileAccessDialogProps) {
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Google's answer can arrive after the user chose Not now; a refusal is then no longer worth showing.
  const dismissed = useRef(false);
  const close = () => { dismissed.current = true; setProblem(null); onClose(); };
  const press = async () => {
    // Before anything is waited for, or the browser blocks Google's window.
    const asking = allow();
    dismissed.current = false;
    setWaiting(true);
    setProblem(null);
    const answer = await asking;
    setWaiting(false);
    if (answer.allowed) showToast({ message: fileAccessAllowed(action) });
    else if (dismissed.current) return;
    else if (answer.message) { setProblem(answer.message); return; }
    if (!dismissed.current) close();
  };
  return <DialogOrSheet presentation={presentation} isOpen={action !== null} title="Allow Moddue to use Drive files?"
    onOpenChange={open => { if (!open) close(); }}
    footer={<>
      <Button variant="plain" onPress={close}>Not now</Button>
      <Button onPress={() => { void press(); }} isPending={waiting}>Allow</Button>
    </>}>
    <p>Google asks you to tick a box for Drive files. Moddue then sees only the files you save to or add from Google Drive.</p>
    <div role="status" aria-live="polite">{problem && <InlineNotice tone="error">{problem}</InlineNotice>}</div>
  </DialogOrSheet>;
}

/** What to say once files are allowed. action is what the user can now do again, or null when they were doing nothing. */
export function fileAccessAllowed(action: DriveAction | null): string {
  if (!action) return 'Moddue can now use Drive files.';
  return `Moddue can now use Drive files. ${action === 'save' ? 'Save' : 'Choose Add from Google Drive'} again.`;
}
