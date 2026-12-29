// The PDF viewer: a dialog covering the whole window, above the page or form the PDF was opened from.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ToolbarRow, ToolbarSurface } from '../../../components/Toolbar/Toolbar';
import { useWideWindow } from '../../../shell/useWideWindow';
import { DownloadConfirmDialog } from '../../files/components/DownloadConfirmDialog';
import { openElsewhere, openFileMessages } from '../../files/openFile';
import { PdfDocument, PdfPages } from '../engine/PdfPages';
import { usePdfContents } from '../usePdfContents';
import { FindInPdf } from './FindInPdf';
import { PageButton } from './PageButton';
import { PasswordPrompt } from './PasswordPrompt';
import { openElsewhereLabel, PdfMenu, PdfTools, PdfTopBar } from './PdfTopBar';
import styles from './PdfViewer.module.css';

export function PdfViewer({ fileId, presentation, onClose }: { fileId: string; presentation: Presentation; onClose(): void }) {
  const { pdf, load } = usePdfContents(fileId);
  const [problem, setProblem] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [toolsPlace, setToolsPlace] = useState<HTMLDivElement | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  const isWide = useWideWindow();
  const file = pdf.status === 'loading' ? null : pdf.file;

  const find = () => { if (pages.current) setFinding(true); };
  const closeFind = () => {
    setFinding(false);
    pages.current?.focus();
  };
  const reload = () => { setFinding(false); load(false); };
  const loading = <p className={styles.message} role="status">Loading PDF…</p>;

  return <ModalOverlay isOpen className={styles.overlay} onOpenChange={open => {
    // Escape and Android's Back close Find before the PDF.
    if (!open) (finding ? closeFind : onClose)();
  }}>
    <Modal className={styles.modal}>
      <Dialog className={styles.viewer}>
        <div className={styles.frame} onKeyDown={event => {
          if (event.key.toLowerCase() !== 'f' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || !pages.current) return;
          event.preventDefault();
          find();
        }}>
          <PdfTopBar title={file?.attachment.filename ?? 'PDF'} onClose={onClose} toolsRef={setToolsPlace}
            menu={pdf.status === 'ready' && <PdfMenu file={pdf.file} presentation={presentation} onFind={isWide ? null : find} onProblem={setProblem} onMissing={reload} />} />
          {problem && <div className={styles.problem}><InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice></div>}
          {pdf.status === 'loading' && loading}
          {pdf.status === 'problem' && <div className={styles.message}><InlineNotice tone="error" announcement="assertive"
            action={pdf.canRetry && <Button variant="plain" onPress={reload}>Try again</Button>}>{pdf.message}</InlineNotice></div>}
          {pdf.status === 'ready' && <PdfDocument key={fileId} source={pdf.contents.source} name={pdf.file.attachment.filename} loading={loading}
            locked={unlock => <div className={styles.message}><PasswordPrompt unlock={unlock} /></div>}
            failed={unreadable => <div className={styles.message}>{unreadable
              ? <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={reload}>Try again</Button>}>{openFileMessages.failed}</InlineNotice>
              : <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={() => {
                void openElsewhere(pdf.file).then(({ outcome }) => {
                  if (outcome === 'confirm') reload();
                  else if (outcome !== 'opened') setProblem(openFileMessages[outcome]);
                });
              }}>{openElsewhereLabel}</Button>}>This PDF can’t be shown. It may be damaged.</InlineNotice>}</div>}>
            {finding && <FindInPdf onClose={closeFind} />}
            <PdfPages fileId={fileId} regionRef={pages}>
              {!isWide && <div className={styles.floating}><ToolbarSurface><ToolbarRow label="Pages"><PageButton presentation={presentation} /></ToolbarRow></ToolbarSurface></div>}
            </PdfPages>
            {isWide && toolsPlace && createPortal(<PdfTools presentation={presentation} onFind={find} />, toolsPlace)}
          </PdfDocument>}
        </div>
        <DownloadConfirmDialog presentation={presentation} onCancel={onClose} onConfirm={() => load(true)}
          request={pdf.status === 'confirm' ? { direction: 'down', name: pdf.file.attachment.filename, size: pdf.file.attachment.byteSize } : null} />
      </Dialog>
    </Modal>
  </ModalOverlay>;
}
