// Asks before downloading or uploading files on mobile data when File transfers is set to Wi‑Fi only.
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { formatFileSize } from '../fileListView';
import type { TransferRequest } from '../transfers/driveActions';

type DownloadConfirmDialogProps = {
  presentation: Presentation;
  request: TransferRequest | null;
  onCancel(): void;
  onConfirm(): void;
};

export function DownloadConfirmDialog({ presentation, request, onCancel, onConfirm }: DownloadConfirmDialogProps) {
  const verb = request?.direction === 'up' ? 'Upload' : 'Download';
  return <DialogOrSheet presentation={presentation} isOpen={request !== null} title={`${verb} on mobile data?`}
    onOpenChange={open => { if (!open) onCancel(); }}
    footer={<>
      <Button variant="plain" onPress={onCancel}>Cancel</Button>
      <Button onPress={onConfirm}>{verb}</Button>
    </>}>
    {request && <p>{request.name ? `${request.name} is ${formatFileSize(request.size)}.` : `These files are ${formatFileSize(request.size)} in total.`} File transfers are set to Wi‑Fi only.</p>}
  </DialogOrSheet>;
}
