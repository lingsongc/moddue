// The PDF viewer: a dialog covering the whole window, above the page or form the PDF was opened from.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ToolbarRow, ToolbarSurface } from '../../../components/Toolbar/Toolbar';
import { useWideWindow } from '../../../shell/useWideWindow';
import { DownloadConfirmDialog } from '../../files/components/DownloadConfirmDialog';
import { openElsewhere, openFileMessages } from '../../files/openFile';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { PdfDocument, PdfPages } from '../engine/PdfPages';
import { useAnnotationSession } from '../useAnnotationSession';
import { usePdfContents } from '../usePdfContents';
import { nextToClose } from '../viewerBack';
import { AnnotationControls, type AnnotationControlsHandle } from './AnnotationControls';
import { AnnotationNotice } from './AnnotationNotice';
import { FindInPdf } from './FindInPdf';
import { LeaveUnsavedDialog } from './LeaveUnsavedDialog';
import { PageButton } from './PageButton';
import { PasswordPrompt } from './PasswordPrompt';
import { openElsewhereLabel, PdfMenu, PdfTools, PdfTopBar } from './PdfTopBar';
import styles from './PdfViewer.module.css';

type PdfViewerProps = {
  fileId: string;
  presentation: Presentation;
  onClose(): void;
  /** Hands over a check asked before Back leaves the viewer; true keeps it open. */
  guardBack(check: () => boolean): void;
};

export function PdfViewer({ fileId, presentation, onClose, guardBack }: PdfViewerProps) {
  const { pdf, load } = usePdfContents(fileId);
  const [problem, setProblem] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [toolsPlace, setToolsPlace] = useState<HTMLDivElement | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  const controls = useRef<AnnotationControlsHandle>(null);
  const [isListOpen, setListOpen] = useState(false);
  const [canAnnotate, setCanAnnotate] = useState<boolean | null>(null);
  const annotations = useAnnotationSession(fileId);
  // Kept only while the PDF is open, for a copy made from here.
  const password = useRef<string | null>(null);
  const [isAskingToLeave, setAskingToLeave] = useState(false);
  const isWide = useWideWindow();
  const file = pdf.status === 'loading' ? null : pdf.file;

  const find = () => { if (pages.current) setFinding(true); };
  const closeFind = () => {
    setFinding(false);
    pages.current?.focus();
  };
  const { hasUnsaved } = annotations;
  const isUnsaved = useCallback(() => hasUnsaved() || controls.current?.hasUnsent() === true, [hasUnsaved]);
  const leave = () => {
    if (!isUnsaved()) { onClose(); return; }
    // A save under way usually only needs a moment.
    void Promise.resolve(controls.current?.finish()).then(annotations.settled)
      // A comment that couldn't be handed over stays open with its text.
      .then(() => { if (annotations.hasUnsaved()) setAskingToLeave(true); else onClose(); }, () => {});
  };
  const closeNext = () => {
    const open = controls.current?.open() ?? { typing: false, tool: false, selection: false };
    const next = nextToClose({ ...open, find: finding });
    if (next === 'viewer') leave();
    else if (next === 'find') closeFind();
    else controls.current?.close(next);
  };
  const leaveRef = useRef(leave);
  useEffect(() => { leaveRef.current = leave; });
  useEffect(() => {
    guardBack(() => {
      if (!isUnsaved()) return false;
      leaveRef.current();
      return true;
    });
    const warn = (event: BeforeUnloadEvent) => { if (isUnsaved()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => {
      guardBack(() => false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [guardBack, isUnsaved]);
  const saveBeforeCopy = async () => {
    try {
      await controls.current?.finish();
      await annotations.settled();
    } catch {
      // A comment that couldn't be handed over stays open with its text.
      return false;
    }
    // What couldn't be saved has its notice showing.
    return !isUnsaved();
  };
  const reload = () => { password.current = null; setFinding(false); setCanAnnotate(null); load(false); };
  const loading = <p className={styles.message} role="status">Loading PDF…</p>;

  return <ModalOverlay isOpen className={styles.overlay} onOpenChange={open => { if (!open) closeNext(); }}>
    <Modal className={styles.modal}>
      <Dialog className={styles.viewer}>
        <div className={styles.frame} onKeyDown={event => {
          const isInText = event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea'));
          // Dialogs over the viewer pass their keys on through React.
          if (!isInText && event.currentTarget.contains(event.target as Node) && controls.current?.key(event)) { event.preventDefault(); return; }
          if (event.key.toLowerCase() !== 'f' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || !pages.current) return;
          event.preventDefault();
          find();
        }}>
          <PdfTopBar title={file?.attachment.filename ?? 'PDF'} onClose={leave} toolsRef={setToolsPlace}
            menu={pdf.status === 'ready' && <PdfMenu file={{ ...pdf.file, annotated: annotations.records.length > 0 || (canAnnotate === null && pdf.file.annotated) }} onBeforeCopy={saveBeforeCopy} password={() => password.current} presentation={presentation} onFind={isWide ? null : find} onAnnotations={canAnnotate ? () => setListOpen(true) : null} onProblem={setProblem} onMissing={reload} />} />
          {problem && <div className={styles.problem}><InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice></div>}
          <AnnotationNotice state={annotations.state} onRetry={annotations.retry} onRestore={() => attachmentRepository.restore(fileId)} />
          {canAnnotate === false && <div className={styles.problem}><InlineNotice announcement="polite">This PDF doesn’t allow annotations.</InlineNotice></div>}
          {pdf.status === 'loading' && loading}
          {pdf.status === 'problem' && <div className={styles.message}><InlineNotice tone="error" announcement="assertive"
            action={pdf.canRetry && <Button variant="text" expandTouchTarget onPress={reload}>Try again</Button>}>{pdf.message}</InlineNotice></div>}
          {pdf.status === 'ready' && <PdfDocument key={fileId} fileId={fileId} connectAnnotations={annotations.connect} source={pdf.contents.source} name={pdf.file.attachment.filename} loading={loading}
            locked={unlock => <div className={styles.message}><PasswordPrompt unlock={async typed => {
              const outcome = await unlock(typed);
              if (outcome === 'opened') password.current = typed;
              return outcome;
            }} /></div>}
            failed={unreadable => <div className={styles.message}>{unreadable
              ? <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={reload}>Try again</Button>}>{openFileMessages.failed}</InlineNotice>
              : <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={() => {
                void openElsewhere(pdf.file).then(({ outcome }) => {
                  if (outcome === 'confirm') reload();
                  else if (outcome !== 'opened') setProblem(openFileMessages[outcome]);
                });
              }}>{openElsewhereLabel}</Button>}>This PDF can’t be shown. It may be damaged.</InlineNotice>}</div>}>
            {finding && <FindInPdf onClose={closeFind} />}
            <PdfPages fileId={fileId} regionRef={pages}>
              <AnnotationControls handle={controls} region={pages} presentation={presentation} session={annotations} onCanAnnotate={setCanAnnotate}
                isListOpen={isListOpen} onCloseList={() => setListOpen(false)}>
                {!isWide && <ToolbarSurface><ToolbarRow label="Pages"><PageButton presentation={presentation} /></ToolbarRow></ToolbarSurface>}
              </AnnotationControls>
            </PdfPages>
            {isWide && toolsPlace && createPortal(<PdfTools presentation={presentation} onFind={find} />, toolsPlace)}
          </PdfDocument>}
        </div>
        <LeaveUnsavedDialog presentation={presentation} isOpen={isAskingToLeave} onStay={() => setAskingToLeave(false)} onLeave={onClose} />
        <DownloadConfirmDialog presentation={presentation} onCancel={onClose} onConfirm={() => load(true)}
          request={pdf.status === 'confirm' ? { direction: 'down', name: pdf.file.attachment.filename, size: pdf.file.attachment.byteSize } : null} />
      </Dialog>
    </Modal>
  </ModalOverlay>;
}
