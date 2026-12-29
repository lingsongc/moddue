// What a file can do, shared by a folder's list, the Files section of a task or event, and the badges in a note:
// open it, save a copy, retry its upload, change offline access and link it to tasks, events and notes, with the
// dialogs these need and the problem to show when one fails. Downloading on mobile data asks first, then carries on
// with whichever action asked.
import { useEffect, useRef, useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { viewFile } from '../../../shell/fileView';
import { attachmentRepository } from '../data-access/attachmentStore';
import type { ListedFile, OfflineTarget } from '../data-access/attachmentRepository';
import { openFile, openFileMessages } from '../openFile';
import { saveFileCopy } from '../saveFileCopy';
import { DownloadConfirmDialog } from './DownloadConfirmDialog';
import { ImagePreview } from './ImagePreview';
import { LinkToDialog } from './LinkToDialog';

export function useFileActions(presentation: Presentation) {
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ name: string; src: string; release(): void } | null>(null);
  const [linking, setLinking] = useState<ListedFile | null>(null);
  // Which action waits for the mobile-data answer, so agreeing carries on with it.
  const [confirming, setConfirming] = useState<{ files: ListedFile[]; action: 'open' | 'download' } | null>(null);

  // Opening can wait for a download; another file opened since, or leaving the page, means this one must not appear.
  const latestOpen = useRef(0);
  useEffect(() => () => { latestOpen.current += 1; }, []);

  const open = async (file: ListedFile, confirmed = false) => {
    setProblem(null);
    const opening = ++latestOpen.current;
    const result = await openFile(file, { confirmed });
    if (opening !== latestOpen.current) {
      if (result.outcome === 'preview') result.release();
      return;
    }
    if (result.outcome === 'preview') setPreview({ name: file.attachment.filename, src: result.src, release: result.release });
    else if (result.outcome === 'confirm') setConfirming({ files: [file], action: 'open' });
    else if (result.outcome === 'view') viewFile(file.attachment.id);
    else setProblem(openFileMessages[result.outcome]);
  };
  const saveCopies = async (files: ListedFile[], confirmed = false) => {
    setProblem(null);
    for (const [index, file] of files.entries()) {
      const result = await saveFileCopy(file, { confirmed });
      if (result.outcome === 'saved') continue;
      if (result.outcome === 'confirm') setConfirming({ files: files.slice(index), action: 'download' });
      else setProblem(openFileMessages[result.outcome]);
      return;
    }
  };
  const retryUpload = async (file: ListedFile) => {
    setProblem(null);
    try {
      await attachmentRepository.retryUpload(file.attachment.id);
    } catch {
      setProblem(`Couldn’t retry uploading ${file.attachment.filename}. Try again.`);
    }
  };
  const setOffline = async (targets: OfflineTarget[], on: boolean) => {
    setProblem(null);
    try {
      for (const target of targets) await attachmentRepository.setAvailableOffline(target, on);
    } catch {
      setProblem('Couldn’t change offline access. Try again.');
    }
  };

  const dialogs = <>
    {preview && <ImagePreview presentation={presentation} name={preview.name} src={preview.src}
      onClose={() => { preview.release(); setPreview(null); }} />}
    {linking && <LinkToDialog presentation={presentation} file={linking} onClose={() => setLinking(null)} />}
    <DownloadConfirmDialog presentation={presentation}
      request={confirming ? { direction: 'down', name: confirming.files.length === 1 ? confirming.files[0].attachment.filename : null,
        size: confirming.files.reduce((sum, file) => sum + file.attachment.byteSize, 0) } : null}
      onCancel={() => setConfirming(null)} onConfirm={() => {
        const waiting = confirming;
        setConfirming(null);
        if (waiting?.action === 'open') void open(waiting.files[0], true);
        else if (waiting) void saveCopies(waiting.files, true);
      }} />
  </>;

  return { problem, setProblem, open, saveCopies, retryUpload, setOffline, linkTo: setLinking, dialogs };
}
