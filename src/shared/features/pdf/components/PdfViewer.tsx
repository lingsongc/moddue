// The PDF viewer: a dialog covering the whole window, above the page or form the PDF was opened from.
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { X } from '@keyline-icons/react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { DownloadConfirmDialog } from '../../files/components/DownloadConfirmDialog';
import type { ListedFile } from '../../files/data-access/attachmentRepository';
import { openElsewhere, openFileMessages } from '../../files/openFile';
import { usePdfContents } from '../usePdfContents';
import styles from './PdfViewer.module.css';

const openElsewhereLabel = Capacitor.isNativePlatform() ? 'Open in another app' : 'Open in new tab';

export function PdfViewer({ fileId, presentation, onClose }: { fileId: string; presentation: Presentation; onClose(): void }) {
  const { pdf, load } = usePdfContents(fileId);
  const [problem, setProblem] = useState<string | null>(null);
  const file = pdf.status === 'loading' ? null : pdf.file;
  const openOutside = async (opened: ListedFile) => {
    setProblem(null);
    const { outcome } = await openElsewhere(opened);
    // Its contents were cleared while it was open, so it is asked for again here.
    if (outcome === 'confirm') load(false);
    else if (outcome !== 'opened') setProblem(openFileMessages[outcome]);
  };
  return <ModalOverlay isOpen className={styles.overlay} onOpenChange={open => { if (!open) onClose(); }}>
    <Modal className={styles.modal}>
      <Dialog className={styles.viewer}>
        <header className={styles.bar}>
          <Button variant="plain" iconOnly icon={<X />} aria-label="Close PDF" onPress={onClose} />
          <Heading slot="title" className={styles.title}>{file?.attachment.filename ?? 'PDF'}</Heading>
        </header>
        <div className={styles.content}>
          {pdf.status === 'loading' && <p role="status">Loading PDF…</p>}
          {pdf.status === 'problem' && <InlineNotice tone="error" announcement="assertive"
            action={pdf.canRetry && <Button variant="plain" onPress={() => load(false)}>Try again</Button>}>{pdf.message}</InlineNotice>}
          {pdf.status === 'ready' && <Button onPress={() => { void openOutside(pdf.file); }}>{openElsewhereLabel}</Button>}
          {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
        </div>
        <DownloadConfirmDialog presentation={presentation} onCancel={onClose} onConfirm={() => load(true)}
          request={pdf.status === 'confirm' ? { direction: 'down', name: pdf.file.attachment.filename, size: pdf.file.attachment.byteSize } : null} />
      </Dialog>
    </Modal>
  </ModalOverlay>;
}
