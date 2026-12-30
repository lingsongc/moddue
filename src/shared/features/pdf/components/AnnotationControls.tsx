// Everything for annotating the open PDF: its toolbar, the comment editor and the list, and the keys for them.
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useNarrowerThan } from '../../../shell/useNarrowerThan';
import { useMarkStyles } from '../annotationStyles';
import { doFingersDraw, fingerDrawing } from '../fingerDrawing';
import { openCommentDraft, type CommentDraft } from '../commentDraft';
import type { AnnotationRecord } from '../domain/annotation';
import { useAnnotationTools, useCommentPresses, useMissingCharacters, type ScreenPlace } from '../engine/annotationTools';
import type { useAnnotationSession } from '../useAnnotationSession';
import { AnnotationListDialog } from './AnnotationList';
import { CommentEditor } from './CommentEditor';
import { PdfToolbar, type StyleTarget } from './PdfToolbar';
import styles from './PdfViewer.module.css';

export type AnnotationControlsHandle = {
  /** What is open in the pages, for Escape and Back. */
  open(): { typing: boolean; tool: boolean; selection: boolean };
  close(part: 'typing' | 'tool' | 'selection'): void;
  /** Whether typed text or a drawing hasn't reached the annotation session yet. */
  hasUnsent(): boolean;
  /** Ends typing and drawing, and hands both over to be saved. */
  finish(): Promise<void>;
  /** Handles a key pressed anywhere in the viewer except in a text field; true when it did something. */
  key(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean;
};

type AnnotationControlsProps = {
  handle: Ref<AnnotationControlsHandle>;
  region: RefObject<HTMLDivElement | null>;
  presentation: Presentation;
  session: Pick<ReturnType<typeof useAnnotationSession>, 'state' | 'records' | 'setEditing' | 'flush'>;
  /** Told once whether the PDF allows annotations. */
  onCanAnnotate(can: boolean): void;
  isListOpen: boolean;
  onCloseList(): void;
  /** Floats above the toolbar. */
  children?: ReactNode;
};

// The width the tools need in one row with a chosen tool's options.
const fullToolbarWidth = 616;
type OpenComment = { id: string; draft: CommentDraft; at: ScreenPlace };

export function AnnotationControls({ handle, region, presentation, session, onCanAnnotate, isListOpen, onCloseList, children }: AnnotationControlsProps) {
  const mark = useMarkStyles();
  const tools = useAnnotationTools(mark, region);
  const bar = useRef<HTMLDivElement>(null);
  const isCompact = useNarrowerThan(bar, fullToolbarWidth);
  const missing = useMissingCharacters(tools.typing);
  const [comment, setComment] = useState<OpenComment | null>(null);
  const { records, setEditing, flush } = session;
  const { isPdfDeleted } = session.state;
  const { canMark } = tools;
  const canEdit = canMark && !isPdfDeleted;
  useEffect(() => onCanAnnotate(canMark), [canMark, onCanAnnotate]);

  const editComment = (id: string) => {
    const found = tools.placeOf(id);
    if (!found || !canEdit || comment) return;
    setEditing(id);
    setComment({ id, at: found.at, draft: openCommentDraft(found.text, { save: text => tools.setText(id, text), remove: () => tools.remove(id) }) });
  };
  const wasStored = useRef<string | null>(null);
  const closeComment = async (isDeleting = false) => {
    if (!comment) return;
    wasStored.current = null;
    try {
      if (isDeleting) await tools.remove(comment.id); else await comment.draft.close();
    } catch (error) {
      showToast({ message: isDeleting ? 'Couldn’t delete this comment. Try again.' : 'Couldn’t save this comment. Try again.', tone: 'error' });
      throw error;
    }
    setComment(null);
    setEditing(null);
    region.current?.focus();
  };
  useCommentPresses(region, editComment);

  // A comment that was stored and now isn't was deleted somewhere else; this editor forgets it before deleting it itself.
  useEffect(() => {
    if (!comment) { wasStored.current = null; return; }
    if (records.some(({ id }) => id === comment.id)) wasStored.current = comment.id;
    else if (wasStored.current === comment.id) comment.draft.setDeleted();
  }, [comment, records]);

  const { chooseTool, endTyping, clearSelection, finishDrawing } = tools;
  const putDown = useRef(() => {});
  useEffect(() => { putDown.current = () => { void chooseTool(null); }; });
  useEffect(() => { if (isPdfDeleted) putDown.current(); }, [isPdfDeleted]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== 'hidden') return;
      void comment?.draft.flush().catch(() => {});
      flush();
      void finishDrawing().then(flush);
      // The library hands over the last typed letters a moment after they are typed.
      setTimeout(flush, 300);
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [comment, flush, finishDrawing]);

  const remove = () => { void tools.removeSelected(); region.current?.focus(); };
  useImperativeHandle(handle, () => ({
    open: () => ({ typing: tools.typing !== null, tool: tools.tool !== null, selection: tools.hasSelection }),
    close(part) {
      if (part === 'typing') void endTyping();
      else if (part === 'tool') void chooseTool(null);
      else clearSelection();
      region.current?.focus();
    },
    hasUnsent: () => comment?.draft.isUnsaved() === true || tools.typing !== null || tools.isDrawing(),
    async finish() {
      await finishDrawing();
      await closeComment();
      if (tools.typing !== null) await endTyping();
    },
    key({ key, ctrlKey, metaKey, shiftKey, altKey }) {
      if (!canEdit || altKey || tools.typing !== null) return false;
      const letter = key.toLowerCase();
      if (ctrlKey || metaKey) {
        if (letter === 'z' && !shiftKey && tools.canUndo) void tools.undo();
        else if ((letter === 'y' || letter === 'z' && shiftKey) && tools.canRedo) void tools.redo();
        else return false;
        return true;
      }
      if (key !== 'Delete' && key !== 'Backspace' || tools.selectedCount === 0) return false;
      remove();
      return true;
    },
  }));

  const selected = tools.selectedMark;
  /** Set by a choice made while typing, for when its menu gives focus back to the toolbar. */
  const returnsToText = useRef(false);
  const restyle = (id: string, change: { colour?: string; textSize?: number; width?: number }) => {
    returnsToText.current = tools.typing !== null;
    void tools.restyle(id, change);
  };
  const editText = ({ id, kind }: Pick<AnnotationRecord, 'id' | 'kind'>) => {
    if (kind === 'comment') { editComment(id); return; }
    tools.type(id);
    // After the menu or list it was chosen from has given its focus back.
    setTimeout(tools.returnToText, 100);
  };
  const { tool } = tools;
  const isInk = tool === 'pen' || tool === 'highlighter';
  const fingers = fingerDrawing.use();
  const style: StyleTarget | null = tools.selectedCount > 0
    ? selected && { ...selected, setColour: colour => restyle(selected.id, { colour }), setTextSize: size => restyle(selected.id, { textSize: size }),
      setWidth: width => restyle(selected.id, { width }) }
    : tool && tool !== 'eraser' ? { kind: tool, colour: mark.colours[tool], textSize: tool === 'textBox' ? mark.textSize : null, width: isInk ? mark.widths[tool] : null,
      setColour: colour => mark.setColour(tool, colour), setTextSize: mark.setTextSize, setWidth: width => { if (isInk) mark.setWidth(tool, width); } } : null;

  return <>
    <div ref={bar} className={styles.floating} onFocus={() => {
      if (!returnsToText.current) return;
      returnsToText.current = false;
      setTimeout(tools.returnToText);
    }}>
      {missing.length > 0 && <div className={styles.missing}><InlineNotice announcement="polite">
        Text boxes can’t show {missing.slice(0, 5).join(' ')}. Use a comment instead.</InlineNotice></div>}
      {children}
      {canEdit && <PdfToolbar tool={tools.tool} onTool={kind => { void chooseTool(kind); }} isCompact={isCompact} canUndo={tools.canUndo} canRedo={tools.canRedo}
        onUndo={() => { void tools.undo(); }} onRedo={() => { void tools.redo(); }} style={style}
        fingers={(isInk || tool === 'eraser') && navigator.maxTouchPoints > 0 ? { draw: doFingersDraw(fingers), setDraw: draw => fingerDrawing.set(draw ? 'on' : 'off') } : null}
        selection={tools.selectedCount === 0 ? null : {
          onEdit: selected && tools.typing === null && (selected.kind === 'comment' || selected.kind === 'textBox') ? () => editText(selected) : null, onDelete: remove }} />}
    </div>
    {comment && <CommentEditor presentation={presentation} draft={comment.draft} at={comment.at}
      onClose={() => { closeComment().catch(() => {}); }} onDelete={() => { closeComment(true).catch(() => {}); }} />}
    <AnnotationListDialog presentation={presentation} isOpen={isListOpen} onClose={onCloseList} records={records} isDisabled={!canEdit}
      onGoTo={record => { onCloseList(); tools.goTo(record); }}
      onEdit={record => { onCloseList(); tools.goTo(record); editText(record); }}
      onDelete={({ id }) => { void tools.remove(id); }} />
  </>;
}
