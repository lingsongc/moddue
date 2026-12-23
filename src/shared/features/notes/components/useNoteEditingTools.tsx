// What a note's text can have inserted and edited beyond typing: equations and images, with the dialogs these need. Places
// are held in the shared text while a dialog is open or a file is saving, so edits from another device don't move them.
import { useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NameDialog } from '../../../components/Dialog/NameDialog';
import { showToast } from '../../../components/Toast/toastQueue';
import { attachmentScheme } from '../../../sync/notes/noteText';
import type { Place } from '../../../sync/placement';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { ensureContents, imageAddress } from '../../files/openFile';
import { focusText } from '../editor/focusText';
import type { NoteEditing } from '../editor/noteEditing';
import { createNoteImages, pastedFiles } from '../editor/noteImages';
import { closedAround, holdPosition, insertBlocks, insertInline, type HeldPosition } from '../editor/noteInsertion';
import { ChooseImageDialog } from './ChooseImageDialog';
import { EquationDialog, type EquationDraft } from './EquationDialog';
import type { InsertActions } from './InsertMenu';

/** The editor's own events that belong to these tools; each returns whether it was handled. */
export type NoteInput = { paste(event: ClipboardEvent): boolean; drop(event: DragEvent): boolean; keyDown(event: KeyboardEvent): boolean };
type ToolOptions = { editor: Editor; canEdit: boolean; place: Place; presentation: Presentation; input: RefObject<NoteInput | null> };
type Editing = { kind: 'equation'; at: HeldPosition; saved: ProseMirrorNode | null; inlineOnly: boolean }
  | { kind: 'description'; at: HeldPosition; saved: ProseMirrorNode } | { kind: 'choose-image'; at: HeldPosition };

const noteImages = createNoteImages({ files: attachmentRepository, ensure: ensureContents, address: imageAddress });
const changedElsewhere = 'This was changed or removed on another device or tab. Close this and try again.';
const equationTypes = ['inlineMath', 'blockMath'];

export function useNoteEditingTools({ editor, canEdit, place, presentation, input }: ToolOptions) {
  const [open, setOpen] = useState<Editing | null>(null);
  const latest = useRef({ canEdit, place });
  latest.current = { canEdit, place };

  const tools = useMemo(() => {
    const hold = (position: number) => holdPosition(editor.state, position);
    const canChange = () => latest.current.canEdit && !editor.isDestroyed;
    const nodeAt = (position: number) => editor.state.doc.nodeAt(position);
    const editEquation = (position: number) => {
      const saved = nodeAt(position);
      if (canChange() && saved && equationTypes.includes(saved.type.name)) {
        setOpen({ kind: 'equation', at: hold(position), saved, inlineOnly: closedAround(editor.state, position) !== null });
      }
    };
    const describeImage = (position: number) => {
      const saved = nodeAt(position);
      if (canChange() && saved?.type.name === 'image') setOpen({ kind: 'description', at: hold(position), saved });
    };
    const removeImage = (position: number) => {
      const saved = nodeAt(position);
      if (!canChange() || saved?.type.name !== 'image') return;
      editor.view.dispatch(editor.state.tr.delete(position, position + saved.nodeSize));
      focusText(editor);
    };
    const insertImages = (at: HeldPosition, ids: readonly string[]) => {
      const { state } = editor;
      const images = ids.map(id => state.schema.nodes.image.create({ src: `${attachmentScheme}${id}` }));
      editor.view.dispatch(insertBlocks(state, at(state) ?? state.doc.content.size, images));
      focusText(editor);
    };
    const addImages = async (files: readonly Blob[], position: number) => {
      const at = hold(position);
      const { ids, refused } = await noteImages.add(files, latest.current.place);
      if (refused) showToast({ message: refused, tone: 'error' });
      if (!ids.length) return;
      if (canChange()) insertImages(at, ids);
      else {
        showToast({ message: 'The image wasn’t added, because the note was closed.', tone: 'error' });
        await noteImages.discard(ids).catch(() => {});
      }
    };
    const saveEquation = ({ at, saved }: Extract<Editing, { kind: 'equation' }>, { latex, block }: EquationDraft): string | null => {
      if (!canChange()) return 'This note can’t be edited now.';
      const { state } = editor;
      const position = at(state);
      const { inlineMath, blockMath } = state.schema.nodes;
      if (saved && (position === null || !state.doc.nodeAt(position)?.eq(saved))) return changedElsewhere;
      const target = position ?? state.doc.content.size;
      const type = block ? blockMath : inlineMath;
      if (saved?.type === type) editor.view.dispatch(state.tr.setNodeMarkup(target, null, { ...saved.attrs, latex }));
      else if (!block) {
        const equation = inlineMath.create({ latex });
        editor.view.dispatch(saved ? state.tr.replaceWith(target, target + saved.nodeSize, state.schema.nodes.paragraph.create(null, equation))
          : insertInline(state, target, equation));
      } else {
        const start = saved ? state.apply(state.tr.delete(target, target + saved.nodeSize)) : state;
        const insertion = insertBlocks(start, target, [blockMath.create({ latex })]);
        if (saved) {
          const change = state.tr.delete(target, target + saved.nodeSize);
          insertion.steps.forEach(step => change.step(step));
          editor.view.dispatch(change.scrollIntoView());
        } else editor.view.dispatch(insertion);
      }
      focusText(editor);
      return null;
    };
    const saveDescription = async ({ at, saved }: Extract<Editing, { kind: 'description' }>, description: string) => {
      const position = at(editor.state);
      const image = position === null ? null : nodeAt(position);
      if (!canChange() || position === null || image?.type.name !== 'image' || image.attrs.src !== saved.attrs.src) throw new Error(changedElsewhere);
      editor.view.dispatch(editor.state.tr.setNodeMarkup(position, null, { ...image.attrs, alt: description || null }));
    };
    const insert: InsertActions = {
      images: files => { void addImages(files, editor.state.selection.to); },
      chooseImage: () => setOpen({ kind: 'choose-image', at: hold(editor.state.selection.to) }),
      equation: () => {
        const { to } = editor.state.selection;
        setOpen({ kind: 'equation', at: hold(to), saved: null, inlineOnly: closedAround(editor.state, to) !== null });
      },
    };
    const events: NoteInput = {
      paste(event) {
        const data = event.clipboardData;
        const files = data && pastedFiles({ files: [...data.files], html: data.getData('text/html') });
        if (!files || !canChange()) return false;
        void addImages(files, editor.state.selection.to);
        return true;
      },
      drop(event) {
        const files = [...event.dataTransfer?.files ?? []];
        if (!files.length) return false;
        // Left to the browser, a dropped file would replace the app's page.
        event.preventDefault();
        const position = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        if (canChange()) void addImages(files, position ?? editor.state.doc.content.size);
        return true;
      },
      keyDown(event) {
        const { selection } = editor.state;
        if (event.key !== 'Enter' || event.isComposing || !canChange() || !(selection instanceof NodeSelection)) return false;
        if (equationTypes.includes(selection.node.type.name)) editEquation(selection.from);
        else if (selection.node.type.name === 'image') describeImage(selection.from);
        else return false;
        return true;
      },
    };
    return { editEquation, describeImage, removeImage, insertImages, saveEquation, saveDescription, insert, events };
  }, [editor]);
  useImperativeHandle(input, () => tools.events, [tools]);

  const editing = useMemo<NoteEditing>(() => ({ canEdit, images: noteImages, editEquation: tools.editEquation,
    describeImage: tools.describeImage, removeImage: tools.removeImage }), [canEdit, tools]);
  const close = () => setOpen(null);
  const dialogs = <>
    {open?.kind === 'equation' && <EquationDialog presentation={presentation} inlineOnly={open.inlineOnly} onClose={close}
      equation={open.saved && { latex: String(open.saved.attrs.latex ?? ''), block: open.saved.type.name === 'blockMath' }}
      onSave={equation => tools.saveEquation(open, equation)} />}
    {open?.kind === 'description' && <NameDialog presentation={presentation} title="Image description" label="Description" isOptional
      initialName={String(open.saved.attrs.alt ?? '')} failure={changedElsewhere} onClose={close}
      onSave={description => tools.saveDescription(open, description)} />}
    {open?.kind === 'choose-image' && <ChooseImageDialog presentation={presentation} moduleId={place.moduleId} onClose={close}
      onChoose={id => { if (latest.current.canEdit) tools.insertImages(open.at, [id]); }} />}
  </>;
  return { editing, insert: tools.insert, dialogs };
}
