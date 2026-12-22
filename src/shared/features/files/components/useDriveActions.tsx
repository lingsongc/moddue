// What a folder does with Google Drive: save one file or the whole folder there, and add picked files from it, with the
// mobile data question and the one that offers to allow Drive files. Results are toasts, because the user may have left the page by then.
import { useEffect, useRef, useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { showToast } from '../../../components/Toast/toastQueue';
import type { ListedFile } from '../data-access/attachmentRepository';
import type { DriveAction, DriveQuestions, TransferRequest } from '../transfers/driveActions';
import { driveActions } from '../transfers/driveCopyStore';
import { failureMessage } from '../transfers/driveMessages';
import { FileAccessDialog } from './FileAccessDialog';
import { DownloadConfirmDialog } from './DownloadConfirmDialog';

export function useDriveActions(presentation: Presentation, folder: { moduleId: string | null; name: string }) {
  const [asking, setAsking] = useState<TransferRequest | null>(null);
  const [needsAccess, setNeedsAccess] = useState<DriveAction | null>(null);
  // Answers the open question; the copy waits for it, so leaving the page must answer too.
  const answer = useRef<((agreed: boolean) => void) | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => { shown.current = false; answer.current?.(false); };
  }, []);

  const transfer = (request: TransferRequest) => {
    if (!shown.current) {
      showToast({ message: 'Nothing was copied on mobile data. Stay in the folder to allow it, then try again.', tone: 'error' });
      return Promise.resolve(false);
    }
    setAsking(request);
    return new Promise<boolean>(resolve => { answer.current = resolve; });
  };
  const ask: DriveQuestions = { transfer, fileAccess: action => {
    if (shown.current) setNeedsAccess(action);
    else showToast(failureMessage('not-allowed'));
  } };
  const reply = (agreed: boolean) => { setAsking(null); answer.current?.(agreed); };

  return {
    saveFile: (file: ListedFile) => { void driveActions.save([file], file.attachment.filename, folder, ask); },
    saveFolder: (files: readonly ListedFile[]) => { void driveActions.save(files, null, folder, ask); },
    addFromDrive: () => { void driveActions.add(folder, ask); },
    dialog: <>
      <DownloadConfirmDialog presentation={presentation} request={asking} onCancel={() => reply(false)} onConfirm={() => reply(true)} />
      <FileAccessDialog presentation={presentation} action={needsAccess} allow={driveActions.allowFiles} onClose={() => setNeedsAccess(null)} />
    </>,
  };
}
