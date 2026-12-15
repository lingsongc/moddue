// Dialog shown when the final sync before disconnecting didn't finish: try again (or reconnect), cancel, or disconnect anyway.
import { Button } from '../../../components/Button/Button';
import { Dialog } from '../../../components/Dialog/Dialog';
import { countLabel } from '../../../text/countLabel';
import type { FinalSyncResult } from '../finalSync';

type DisconnectDialogProps = {
  result: Extract<FinalSyncResult, { ok: false }> | null;
  onRetry(): void;
  onCancel(): void;
  onDisconnect(): void;
};

export function DisconnectDialog({ result, onRetry, onCancel, onDisconnect }: DisconnectDialogProps) {
  return (
    <Dialog isOpen={result !== null} onOpenChange={open => { if (!open) onCancel(); }} title="Disconnect without syncing?"
      footer={<>
        <Button variant="tonal" onPress={onCancel}>Cancel</Button>
        <Button variant="outline" color="var(--error)" onPress={onDisconnect}>Disconnect anyway</Button>
        <Button onPress={onRetry}>{result?.reason === 'reconnect' ? 'Reconnect' : 'Try again'}</Button>
      </>}>
      {result && (result.pending > 0
        ? <p>Changes to {countLabel(result.pending, 'item', 'items')} on this device haven’t been synced to Google. They’ll stay on this device, but your other devices won’t get them.</p>
        : <p>The last sync didn’t finish, so this device may be missing changes from your other devices.</p>)}
    </Dialog>
  );
}
