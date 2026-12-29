// Brings the contents of the PDF being viewed onto the device, asking first on mobile data, and says why when it can't.
import { useCallback, useEffect, useState } from 'react';
import { attachmentRepository } from '../files/data-access/attachmentStore';
import type { FileContents, ListedFile } from '../files/data-access/attachmentRepository';
import { fileKind } from '../files/domain/attachment';
import { ensureContents, fileGoneMessage, openFileMessages } from '../files/openFile';

export type PdfContents = { status: 'ready'; file: ListedFile; contents: Extract<FileContents, { status: 'ok' }> }
  | { status: 'confirm'; file: ListedFile }
  | { status: 'problem'; file: ListedFile | null; message: string; canRetry: boolean };

export async function loadPdf(id: string, confirmed: boolean): Promise<PdfContents> {
  let file: ListedFile | null = null;
  try {
    file = (await attachmentRepository.listByIds([id])).files[0] ?? null;
    if (!file) return { status: 'problem', file, message: fileGoneMessage, canRetry: true };
    if (fileKind(file.attachment.mimeType) !== 'pdf') return { status: 'problem', file, message: 'This file isn’t a PDF.', canRetry: false };
    const ready = await ensureContents(file, { confirmed });
    if (ready.outcome === 'ok') return { status: 'ready', file: { ...file, onDevice: true }, contents: ready.contents };
    if (ready.outcome === 'confirm') return { status: 'confirm', file };
    return { status: 'problem', file, message: openFileMessages[ready.outcome], canRetry: true };
  } catch {
    return { status: 'problem', file, message: openFileMessages.failed, canRetry: true };
  }
}

/** load(true) carries on after the person agreed to download on mobile data; load(false) tries again. */
export function usePdfContents(id: string): { pdf: PdfContents | { status: 'loading' }; load(confirmed: boolean): void } {
  const [request, setRequest] = useState({ confirmed: false });
  const [pdf, setPdf] = useState<PdfContents | { status: 'loading' }>({ status: 'loading' });
  useEffect(() => {
    let isCurrent = true;
    setPdf({ status: 'loading' });
    void loadPdf(id, request.confirmed).then(loaded => { if (isCurrent) setPdf(loaded); });
    return () => { isCurrent = false; };
  }, [id, request]);
  return { pdf, load: useCallback((confirmed: boolean) => setRequest({ confirmed }), []) };
}
