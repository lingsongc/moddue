// Everything for annotating the open PDF: its toolbar and the comment editor, and the keys for them.
import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useNarrowerThan } from '../../../shell/useNarrowerThan';
import { sharedStyle, useMarkStyles } from '../annotationStyles';
import { doFingersDraw, fingerDrawing } from '../fingerDrawing';
import { openCommentDraft, type CommentDraft } from '../commentDraft';
import { readCopiedPicture, readsCopiedPictures } from '../copiedPicture';
import { preparePicture } from '../preparePicture';
import { pastedFiles } from '../../notes/editor/noteImages';
import type { AnnotationRecord } from '../domain/annotation';
import { recordOfMark, strokeLook } from '../domain/drawingStrokes';
import { useAnnotationTools, useCommentPresses, useMissingCharacters, type MarkChange, type PdfNote, type ScreenPlace } from '../engine/annotationTools';
import { CommentPointer } from '../engine/CommentMarker';
import type { useAnnotationSession } from '../useAnnotationSession';
import { CommentEditor, CommentReader } from './CommentEditor';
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
  session: Pick<ReturnType<typeof useAnnotationSession>, 'state' | 'records' | 'setEditing' | 'flush' | 'pictures'>;
  /** Told once whether the PDF allows annotations. */
  onCanAnnotate(can: boolean): void;
};

// The width the tools need in one row with a chosen tool's options.
const fullToolbarWidth = 700;
type OpenComment = { id: string; isNote: boolean; author: string | null; draft: CommentDraft; at: ScreenPlace };
/** Whether the mark a comment or note belongs to is still there; a stroke can go without its drawing. */
const isStored = (records: readonly AnnotationRecord[], mark: string) => {
  const { id, stroke } = recordOfMark(mark), record = records.find(record => record.id === id);
  return record !== undefined && (stroke === null || strokeLook(record, stroke) !== null);
};

export function AnnotationControls({ handle, region, presentation, session, onCanAnnotate }: AnnotationControlsProps) {
  const mark = useMarkStyles();
  const tools = useAnnotationTools(mark, region);
  const bar = useRef<HTMLDivElement>(null);
  const isCompact = useNarrowerThan(bar, fullToolbarWidth);
  const missing = useMissingCharacters(tools.typing);
  const [comment, setComment] = useState<OpenComment | null>(null);
  const [note, setNote] = useState<PdfNote | null>(null);
  const { records, setEditing, flush, pictures } = session;
  const { isPdfDeleted } = session.state;
  const { canMark } = tools;
  const canEdit = canMark && !isPdfDeleted;
  useEffect(() => onCanAnnotate(canMark), [canMark, onCanAnnotate]);

  /** Opens a comment, or the note on another mark, new or not. */
  const editComment = (id: string) => {
    const found = tools.placeOf(id), isNote = !tools.isComment(id);
    if (!found || !canEdit || comment) return;
    setEditing(recordOfMark(id).id);
    // A mark whose note is cleared stays.
    setComment({ id, isNote, author: found.author, at: found.at, draft: openCommentDraft(found.text, { save: text => tools.setText(id, text),
      remove: async () => { if (!isNote) await tools.remove(id); else if (found.text || tools.hasNote(id)) await tools.setText(id, ''); } }) });
  };
  const wasStored = useRef<string | null>(null);
  const closeComment = async (isDeleting = false) => {
    if (!comment) return;
    wasStored.current = null;
    try {
      if (isDeleting) { comment.draft.change(''); await comment.draft.close(); } else await comment.draft.close();
    } catch (error) {
      showToast({ message: `Couldn’t ${isDeleting ? 'delete' : 'save'} this ${comment.isNote ? 'note' : 'comment'}. Try again.`, tone: 'error' });
      throw error;
    }
    setComment(null);
    setEditing(null);
    region.current?.focus();
  };
  useCommentPresses(region, editComment, setNote);
  const closeNote = () => { setNote(null); region.current?.focus(); };

  // A comment that was stored and now isn't was deleted somewhere else; this editor forgets it before deleting it itself.
  useEffect(() => {
    if (!comment) { wasStored.current = null; return; }
    if (isStored(records, comment.id)) wasStored.current = comment.id;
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

  /** Pictures being added, one after another. */
  const adding = useRef<{ count: number; last: Promise<void> }>({ count: 0, last: Promise.resolve() });
  const addPictures = (find: () => Promise<readonly Blob[]>) => {
    const add = async () => {
      let position = 0;
      for (const file of await find()) {
        const prepared = await preparePicture(file);
        if (prepared.outcome === 'refused') { showToast({ message: prepared.reason, tone: 'error' }); continue; }
        const id = crypto.randomUUID(), { bytes } = await pictures.make(id, prepared.contents);
        if (position === 0) await chooseTool(null);
        await tools.addPicture(id, { bytes, width: prepared.width, height: prepared.height }, position);
        position += 1;
      }
      if (position > 0) region.current?.focus();
    };
    const queue = adding.current;
    queue.count += 1;
    queue.last = queue.last.then(add).catch(() => { showToast({ message: 'Couldn’t add this picture. Try again.', tone: 'error' }); }).finally(() => { queue.count -= 1; });
  };
  const pasteCopied = () => addPictures(async () => {
    const copied = await readCopiedPicture();
    if (!copied) showToast({ message: 'There’s no copied picture to paste.' });
    return copied ? [copied] : [];
  });
  const paste = useRef((_event: ClipboardEvent) => {});
  useEffect(() => {
    paste.current = event => {
      const target = event.target instanceof Element ? event.target : document.body;
      const isInText = target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea'));
      // Over the viewer, dialogs and menus have their own place in the page.
      const isHere = target === document.body || region.current?.closest('[role=dialog]')?.contains(target);
      if (!canEdit || !isHere || isInText || comment || note || tools.typing !== null) return;
      const images = pastedFiles({ files: [...event.clipboardData?.files ?? []], html: event.clipboardData?.getData('text/html') ?? '' })
        ?.filter(({ type }) => type.startsWith('image/')) ?? [];
      if (images.length === 0) return;
      event.preventDefault();
      addPictures(async () => images);
    };
  });
  useEffect(() => {
    if (readsCopiedPictures) return;
    const listen = (event: ClipboardEvent) => paste.current(event);
    document.addEventListener('paste', listen);
    return () => document.removeEventListener('paste', listen);
  }, []);

  const remove = () => { void tools.removeSelected(); region.current?.focus(); };
  useImperativeHandle(handle, () => ({
    open: () => ({ typing: tools.typing !== null, tool: tools.tool !== null, selection: tools.hasSelection }),
    close(part) {
      if (part === 'typing') void endTyping();
      else if (part === 'tool') void chooseTool(null);
      else clearSelection();
      region.current?.focus();
    },
    hasUnsent: () => comment?.draft.isUnsaved() === true || tools.typing !== null || tools.isDrawing() || adding.current.count > 0,
    async finish() {
      await finishDrawing();
      await adding.current.last;
      await closeComment();
      if (tools.typing !== null) await endTyping();
    },
    key({ key, ctrlKey, metaKey, shiftKey, altKey }) {
      if (!canEdit || altKey || tools.typing !== null) return false;
      const letter = key.toLowerCase();
      if (ctrlKey || metaKey) {
        if (letter === 'z' && !shiftKey && tools.canUndo) void tools.undo();
        else if ((letter === 'y' || letter === 'z' && shiftKey) && tools.canRedo) void tools.redo();
        else if (letter === 'v' && !shiftKey && readsCopiedPictures) pasteCopied();
        else return false;
        return true;
      }
      if (key !== 'Delete' && key !== 'Backspace' || tools.selectedCount === 0) return false;
      remove();
      return true;
    },
  }));

  const selected = tools.selectedMarks.length === 1 && tools.selectedCount === 1 ? tools.selectedMarks[0] : null;
  const shared = tools.selectedMarks.length === tools.selectedCount ? sharedStyle(tools.selectedMarks) : null;
  /** Set by a choice made while typing, for when its menu gives focus back to the toolbar. */
  const returnsToText = useRef(false);
  const restyle = (change: MarkChange) => {
    returnsToText.current = tools.typing !== null;
    void tools.restyle(selected?.id ?? null, change);
  };
  const editText = ({ id, kind }: Pick<AnnotationRecord, 'id' | 'kind'>) => {
    if (kind === 'comment') { editComment(id); return; }
    tools.type(id);
    // After the toolbar it was chosen from has given its focus back.
    setTimeout(tools.returnToText, 100);
  };
  const { tool } = tools;
  const isInk = tool === 'pen' || tool === 'highlighter';
  const width = tool !== null && tool in mark.widths ? mark.widths[tool as keyof typeof mark.widths] : null;
  const fingers = fingerDrawing.use();
  const style: StyleTarget | null = tools.selectedCount > 0
    ? shared && { ...shared, setColour: colour => restyle({ colour }), setTextSize: textSize => restyle({ textSize }), setWidth: width => restyle({ width }) }
    : tool && tool !== 'eraser' ? { kind: tool, colour: mark.colours[tool], textSize: tool === 'textBox' ? mark.textSize : null, width,
      setColour: colour => mark.setColour(tool, colour), setTextSize: mark.setTextSize, setWidth: width => mark.setWidth(tool, width) } : null;

  return <>
    <CommentPointer colour={mark.colours.comment} region={region} />
    <div ref={bar} className={styles.floating} onFocus={() => {
      if (!returnsToText.current) return;
      returnsToText.current = false;
      setTimeout(tools.returnToText);
    }}>
      {missing.length > 0 && <div className={styles.missing}><InlineNotice announcement="polite">
        Text boxes can’t show {missing.slice(0, 5).join(' ')}. Use a comment instead.</InlineNotice></div>}
      {canEdit && <PdfToolbar tool={tools.tool} onTool={kind => { void chooseTool(kind); }} isCompact={isCompact} canUndo={tools.canUndo} canRedo={tools.canRedo}
        onUndo={() => { void tools.undo(); }} onRedo={() => { void tools.redo(); }} style={style}
        pictures={{ onChoose: files => { if (files.length > 0) addPictures(async () => files); }, onPaste: readsCopiedPictures ? pasteCopied : null }}
        fingers={(isInk || tool === 'eraser') && navigator.maxTouchPoints > 0 ? { draw: doFingersDraw(fingers), setDraw: draw => fingerDrawing.set(draw ? 'on' : 'off') } : null}
        selection={tools.selectedCount === 0 ? null : {
          onEdit: selected && tools.typing === null && (selected.kind === 'comment' || selected.kind === 'textBox') ? () => editText(selected) : null,
          note: selected && selected.kind !== 'comment' && selected.kind !== 'textBox' ? { exists: selected.hasNote, onOpen: () => editComment(selected.id) } : null, onDelete: remove }} />}
    </div>
    {comment && <CommentEditor presentation={presentation} title={comment.isNote ? 'Note' : 'Comment'} author={comment.author} draft={comment.draft} at={comment.at}
      onClose={() => { closeComment().catch(() => {}); }} onDelete={() => { closeComment(true).catch(() => {}); }} />}
    {note && <CommentReader presentation={presentation} author={note.author} text={note.text} at={note.at} onClose={closeNote} />}
  </>;
}
