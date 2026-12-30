// Downloads files from any menu, with the questions a download can need.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { attachmentRepository } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { createFileCopies } from '../fileCopies';
import { saveFileCopy } from '../saveFileCopy';
import { CopyFailedDialog } from './CopyFailedDialog';
import { CopyFormDialog } from './CopyFormDialog';
import { DownloadConfirmDialog } from './DownloadConfirmDialog';

type FileCopiesProps = {
  presentation: Presentation;
  onProblem(problem: string | null): void;
  /** What the person typed for the protected PDF that is open. */
  password?(): string | null;
};

export function useFileCopies({ presentation, onProblem, password }: FileCopiesProps) {
  const latest = useRef({ onProblem, password });
  latest.current = { onProblem, password };
  const [copies] = useState(() => createFileCopies({
    list: async ids => (await attachmentRepository.listByIds(ids)).files,
    save: (file, options) => saveFileCopy(file, { ...options, password: latest.current.password?.() }),
    onProblem: problem => latest.current.onProblem(problem),
  }));
  const step = useSyncExternalStore(copies.subscribe, copies.state, copies.state);
  // Leaving drops unanswered questions; a file already on its way still arrives.
  useEffect(() => () => { while (copies.state()) copies.cancel(); }, [copies]);

  const waiting = step?.kind === 'confirm' ? step.copies.map(({ file }) => file) : null;
  const dialogs = <>
    {step?.kind === 'form' && <CopyFormDialog key={step.files[0].attachment.id} presentation={presentation} files={step.files} isMaking={step.making}
      onChoose={form => { void copies.choose(form); }} onCancel={copies.cancel} />}
    {step?.kind === 'failed' && <CopyFailedDialog presentation={presentation} name={step.copies[0].file.attachment.filename} isLocked={step.isLocked}
      hasMore={step.copies.length > 1} onOriginal={() => { void copies.takeOriginal(); }} onSkip={() => { void copies.skip(); }} onCancel={copies.cancel} />}
    <DownloadConfirmDialog presentation={presentation} onCancel={copies.cancel} onConfirm={() => { void copies.agree(); }}
      request={waiting ? { direction: 'down', name: waiting.length === 1 ? waiting[0].attachment.filename : null,
        size: waiting.reduce((sum, file) => sum + file.attachment.byteSize, 0) } : null} />
  </>;
  return { start: (files: readonly ListedFile[], options?: { original?: boolean }) => copies.start(files, options), dialogs };
}
