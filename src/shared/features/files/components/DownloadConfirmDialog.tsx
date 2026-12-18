// Asks before downloading a file on mobile data when File transfers is set to Wi‑Fi only.
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { formatFileSize } from '../fileListView';

type DownloadConfirmDialogProps = {
  presentation: Presentation;
  request: { name: string; size: number } | null;
  onCancel(): void;
  onDownload(): void;
};

export function DownloadConfirmDialog({ presentation, request, onCancel, onDownload }: DownloadConfirmDialogProps) {
  return <DialogOrSheet presentation={presentation} isOpen={request !== null} title="Download on mobile data?"
    onOpenChange={open => { if (!open) onCancel(); }}
    footer={<>
      <Button variant="plain" onPress={onCancel}>Cancel</Button>
      <Button onPress={onDownload}>Download</Button>
    </>}>
    {request && <p>{request.name} is {formatFileSize(request.size)}. File transfers are set to Wi‑Fi only.</p>}
  </DialogOrSheet>;
}
