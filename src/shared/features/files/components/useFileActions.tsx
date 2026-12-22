// What a file's row can do, shared by a folder's list and a task's or event's Files section: open it, save a copy, retry
// its upload, change offline access, rename it and link it to tasks and events, with the dialogs these need and the
// problem to show when one fails. Downloading on mobile data asks first, then carries on with whichever action asked.
import { useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { attachmentRepository } from '../data-access/attachmentStore';
import type { ListedFile, OfflineTarget } from '../data-access/attachmentRepository';
import { openFile, openFileMessages } from '../openFile';
import { saveFileCopy } from '../saveFileCopy';
import { DownloadConfirmDialog } from './DownloadConfirmDialog';
import { ImagePreview } from './ImagePreview';
import { LinkToDialog } from './LinkToDialog';
import { RenameFileDialog } from './RenameFileDialog';

export function useFileActions(presentation: Presentation) {
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ name: string; src: string; release(): void } | null>(null);
  const [renaming, setRenaming] = useState<ListedFile | null>(null);
  const [linking, setLinking] = useState<ListedFile | null>(null);
  // Which action waits for the mobile-data answer, so agreeing carries on with it.
  const [confirming, setConfirming] = useState<{ file: ListedFile; action: 'open' | 'download' } | null>(null);

  const open = async (file: ListedFile, confirmed = false) => {
    setProblem(null);
    const result = await openFile(file, { confirmed });
    if (result.outcome === 'preview') setPreview({ name: file.attachment.filename, src: result.src, release: result.release });
    else if (result.outcome === 'confirm') setConfirming({ file, action: 'open' });
    else if (result.outcome !== 'opened') setProblem(openFileMessages[result.outcome]);
  };
  const saveCopy = async (file: ListedFile, confirmed = false) => {
    setProblem(null);
    const result = await saveFileCopy(file, { confirmed });
    if (result.outcome === 'confirm') setConfirming({ file, action: 'download' });
    else if (result.outcome !== 'saved') setProblem(openFileMessages[result.outcome]);
  };
  const retryUpload = async (file: ListedFile) => {
    setProblem(null);
    try {
      await attachmentRepository.retryUpload(file.attachment.id);
    } catch {
      setProblem(`Couldn’t retry uploading ${file.attachment.filename}. Try again.`);
    }
  };
  const setOffline = async (target: OfflineTarget, on: boolean) => {
    setProblem(null);
    try {
      await attachmentRepository.setAvailableOffline(target, on);
    } catch {
      setProblem('Couldn’t change offline access. Try again.');
    }
  };

  const dialogs = <>
    {preview && <ImagePreview presentation={presentation} name={preview.name} src={preview.src}
      onClose={() => { preview.release(); setPreview(null); }} />}
    {renaming && <RenameFileDialog presentation={presentation} file={renaming} onClose={() => setRenaming(null)} />}
    {linking && <LinkToDialog presentation={presentation} file={linking} onClose={() => setLinking(null)} />}
    <DownloadConfirmDialog presentation={presentation}
      request={confirming?.file.version ? { direction: 'down', name: confirming.file.attachment.filename, size: confirming.file.version.byteSize } : null}
      onCancel={() => setConfirming(null)} onConfirm={() => {
        const waiting = confirming;
        setConfirming(null);
        if (waiting?.action === 'open') void open(waiting.file, true);
        else if (waiting) void saveCopy(waiting.file, true);
      }} />
  </>;

  return { problem, setProblem, open, saveCopy, retryUpload, setOffline, rename: setRenaming, linkTo: setLinking, dialogs };
}
