// The text of one comment, or of the note on another mark, in a popover beside it on the web and a bottom sheet in the app view. It saves as the person types;
// if the comment is deleted elsewhere meanwhile, the text stays so it can be copied. One that came with the PDF can only be read.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Dialog, Popover } from 'react-aria-components';
import menuStyles from '../../../components/ActionMenu/ActionMenu.module.css';
import { BottomSheet } from '../../../components/BottomSheet/BottomSheet';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import type { CommentDraft } from '../commentDraft';
import { maximumAnnotationText } from '../domain/annotation';
import type { ScreenPlace } from '../engine/annotationTools';
import styles from './PdfViewer.module.css';

type CommentEditorProps = {
  presentation: Presentation;
  title?: 'Comment' | 'Note';
  /** Who wrote it, where the PDF it came with says so. */
  author?: string | null;
  draft: CommentDraft;
  at: ScreenPlace;
  onClose(): void;
  onDelete(): void;
};

export function CommentEditor({ draft, author, onDelete, ...frame }: CommentEditorProps) {
  return <CommentFrame {...frame}>{isTitled => <CommentFields title={frame.title} author={author} isTitled={isTitled} draft={draft} onClose={frame.onClose} onDelete={onDelete} />}</CommentFrame>;
}

type FrameProps = Pick<CommentEditorProps, 'presentation' | 'title' | 'at' | 'onClose'>;

export function CommentReader({ text, author, ...frame }: FrameProps & Pick<CommentEditorProps, 'author'> & { text: string }) {
  return <CommentFrame {...frame}>{isTitled => <CommentText isTitled={isTitled} author={author} text={text} onClose={frame.onClose} />}</CommentFrame>;
}

/** children: told whether what they are shown in already has the title. */
function CommentFrame({ presentation, title = 'Comment', at, onClose, children }: FrameProps & { children(isTitled: boolean): ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const close = (open: boolean) => { if (!open) onClose(); };
  if (presentation === 'sheet') return <BottomSheet isOpen title={title} onOpenChange={close}>{children(true)}</BottomSheet>;
  return <>
    <span ref={anchor} aria-hidden="true" style={{ position: 'fixed', insetInlineStart: at.x, insetBlockStart: at.y, inlineSize: 24, blockSize: at.height }} />
    <Popover triggerRef={anchor} isOpen placement="bottom start" className={`${menuStyles.popover} ${styles.commentPopover}`} onOpenChange={close}>
      <Dialog aria-label={title} className={styles.comment}>{children(false)}</Dialog>
    </Popover>
  </>;
}

export function CommentText({ isTitled = false, author, text, onClose }: { isTitled?: boolean; author?: string | null; text: string; onClose(): void }) {
  return <div className={styles.commentFields}>
    <TextField label="Comment" isLabelHidden={isTitled} multiline minRows={3} maxRows={8} value={text} isReadOnly description={`${author ? `By ${author}. ` : ''}This came with the PDF, so it can’t be changed here.`} />
    <div className={styles.commentActions}><Button onPress={onClose}>Close</Button></div>
  </div>;
}

export function CommentFields({ isTitled = false, title = 'Comment', author, draft, onClose, onDelete }: { isTitled?: boolean } & Pick<CommentEditorProps, 'title' | 'author' | 'draft' | 'onClose' | 'onDelete'>) {
  const { text, isDeleted } = useSyncExternalStore(draft.subscribe, draft.state, draft.state);
  const field = useRef<HTMLDivElement>(null);
  // The cursor goes after what is already written.
  useEffect(() => {
    const area = field.current?.querySelector('textarea');
    area?.focus();
    area?.setSelectionRange(area.value.length, area.value.length);
  }, []);
  const copy = () => navigator.clipboard.writeText(text)
    .catch(() => showToast({ message: 'Couldn’t copy the text. Try again.', tone: 'error' }));
  return <div ref={field} className={styles.commentFields}>
    {isDeleted && <InlineNotice tone="error" announcement="assertive">This {title.toLowerCase()} was deleted. Copy the text if you still need it.</InlineNotice>}
    <TextField label={title} isLabelHidden={isTitled} multiline minRows={3} maxRows={8} value={text} maxLength={maximumAnnotationText} isReadOnly={isDeleted}
      description={author ? `By ${author}` : undefined} onChange={draft.change} />
    <div className={styles.commentActions}>
      {isDeleted ? <Button variant="plain" onPress={() => { void copy(); }}>Copy text</Button> : <Button variant="plain" onPress={onDelete}>{title === 'Note' ? 'Delete note' : 'Delete'}</Button>}
      <Button onPress={onClose}>{isDeleted ? 'Close' : 'Done'}</Button>
    </div>
  </div>;
}
