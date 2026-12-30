// What a note's text can have inserted and edited beyond typing: files, equations and images, with the dialogs these need. Places
// are held in the shared text while a dialog is open or a file is saving, so edits from another device don't move them.
import { useCallback, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NameDialog } from '../../../components/Dialog/NameDialog';
import { showToast } from '../../../components/Toast/toastQueue';
import { attachmentScheme, fileNode } from '../../../sync/notes/noteText';
import type { Place } from '../../../sync/placement';
import { attachmentRepository } from '../../files/data-access/attachmentStore';
import { attachmentMimeTypes, fileKind, fileMimeType, type AttachmentRecord } from '../../files/domain/attachment';
import { addFilesProblem, stopsAdding } from '../../files/fileListView';
import { ensureContents, imageAddress } from '../../files/openFile';
import type { FileSearch as Search } from '../editor/fileSearch';
import { focusText } from '../editor/focusText';
import type { NoteEditing, NoteFiles } from '../editor/noteEditing';
import { createNoteImages, pastedFiles } from '../editor/noteImages';
import { closedAround, equationChange, holdNode, holdPosition, insertBlocks, insertFiles, replaceWithFile, type HeldPosition } from '../editor/noteInsertion';
import { AddToNoteDialog } from './AddToNoteDialog';
import { EquationDialog, type EquationDraft } from './EquationDialog';
import { FileSearch } from './FileSearch';
import type { InsertActions } from './InsertMenu';
import { isEquation, useMathEditing } from './useMathEditing';

/** The editor's own events that belong to these tools; each returns whether it was handled. */
export type NoteInput = { paste(event: ClipboardEvent): boolean; drop(event: DragEvent): boolean; keyDown(event: KeyboardEvent): boolean };
type ToolOptions = { editor: Editor; canEdit: boolean; place: Place; presentation: Presentation; input: RefObject<NoteInput | null>;
  files: NoteFiles; search: Search };
type Editing = { kind: 'equation'; at: HeldPosition; saved: ProseMirrorNode | null; inlineOnly: boolean; closed?(at: number | null): void }
  | { kind: 'description'; at: HeldPosition; saved: ProseMirrorNode } | { kind: 'add'; at: HeldPosition };

export const noteImages = createNoteImages({ files: attachmentRepository, ensure: ensureContents, address: imageAddress });
const changedElsewhere = 'This was changed or removed on another device or tab. Close this and try again.';

const positionOf = (doc: ProseMirrorNode, wanted: ProseMirrorNode): number | null => {
  let found: number | null = null;
  doc.descendants((node, position) => { if (node === wanted) found = position; });
  return found;
};

export function useNoteEditingTools({ editor, canEdit, place, presentation, input, files, search }: ToolOptions) {
  const [open, setOpen] = useState<Editing | null>(null);
  const latest = useRef({ canEdit, place, files });
  latest.current = { canEdit, place, files };
  const filePicker = useRef<HTMLInputElement>(null);
  // Where the files being picked or saved go.
  const uploadAt = useRef<HeldPosition | null>(null);
  const editSource = useCallback((position: number, closed?: (at: number | null) => void) => {
    const saved = editor.state.doc.nodeAt(position);
    if (saved) setOpen({ kind: 'equation', at: holdNode(editor.state, position), saved, inlineOnly: closedAround(editor.state, position) !== null, closed });
  }, [editor]);
  const { math, mathAt, open: editEquation, insert: insertEquation } = useMathEditing({ editor, canEdit, editSource });

  const tools = useMemo(() => {
    const hold = (position: number) => holdPosition(editor.state, position);
    const canChange = () => latest.current.canEdit && !editor.isDestroyed;
    const nodeAt = (position: number) => editor.state.doc.nodeAt(position);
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
    const removeFile = (position: number) => {
      const saved = nodeAt(position);
      if (!canChange() || saved?.type.name !== fileNode) return;
      editor.view.dispatch(editor.state.tr.delete(position, position + saved.nodeSize));
      focusText(editor);
    };
    const chooseFile = (file: AttachmentRecord) => {
      const range = search.range(editor);
      if (range && canChange()) editor.view.dispatch(replaceWithFile(editor.state, range, file));
      focusText(editor);
    };
    const chooseUpload = () => {
      const range = search.range(editor);
      if (!range || !canChange()) return;
      editor.view.dispatch(editor.state.tr.delete(range.from, range.to));
      uploadAt.current = hold(range.from);
      filePicker.current?.click();
    };
    const addFiles = async (chosen: readonly File[], at: HeldPosition) => {
      const added: AttachmentRecord[] = [];
      const failures: { name: string; error: unknown }[] = [];
      for (const file of chosen) {
        try {
          added.push((await attachmentRepository.add({ id: crypto.randomUUID(), ...latest.current.place, filename: file.name, contents: file })).attachment);
        } catch (error) {
          failures.push({ name: file.name, error });
          if (stopsAdding(error)) break;
        }
      }
      if (failures.length) showToast({ message: addFilesProblem(failures), tone: 'error' });
      if (!added.length) return;
      if (!canChange()) {
        showToast({ message: 'The file was added to the note’s folder, but not to the note, because the note was closed.', tone: 'error' });
        return;
      }
      const { state } = editor;
      editor.view.dispatch(insertFiles(state, at(state) ?? state.doc.content.size, added));
      focusText(editor);
    };
    const insertImages = (at: HeldPosition, ids: readonly string[]) => {
      const { state } = editor;
      const images = ids.map(id => state.schema.nodes.image.create({ src: `${attachmentScheme}${id}` }));
      editor.view.dispatch(insertBlocks(state, at(state) ?? state.doc.content.size, images));
      focusText(editor);
    };
    // PDFs become badges and images show in the text.
    const addFromDevice = (chosen: readonly File[], at: HeldPosition) => {
      const isPdf = (file: File) => fileKind(fileMimeType(file.name, file.type)) === 'pdf';
      void addFiles(chosen.filter(isPdf), at).then(() => {
        const images = chosen.filter(file => !isPdf(file));
        return images.length ? addImages(images, at) : undefined;
      });
    };
    const addImages = async (images: readonly Blob[], at: HeldPosition) => {
      const { ids, refused } = await noteImages.add(images, latest.current.place);
      if (refused) showToast({ message: refused, tone: 'error' });
      if (!ids.length) return;
      if (canChange()) insertImages(at, ids);
      else {
        showToast({ message: 'The image wasn’t added, because the note was closed.', tone: 'error' });
        await noteImages.discard(ids).catch(() => {});
      }
    };
    const saveEquation = ({ at, saved, closed }: Extract<Editing, { kind: 'equation' }>, { latex, block }: EquationDraft): string | null => {
      if (!canChange()) return 'This note can’t be edited now.';
      const { state } = editor;
      const position = at(state);
      if (saved && (position === null || !state.doc.nodeAt(position)?.eq(saved))) return changedElsewhere;
      const change = equationChange(state, position ?? state.doc.content.size, saved, latex, block);
      editor.view.dispatch(change.tr);
      if (closed) closed(positionOf(editor.state.doc, change.node));
      else focusText(editor);
      return null;
    };
    const saveDescription = async ({ at, saved }: Extract<Editing, { kind: 'description' }>, description: string) => {
      const position = at(editor.state);
      const image = position === null ? null : nodeAt(position);
      if (!canChange() || position === null || image?.type.name !== 'image' || image.attrs.src !== saved.attrs.src) throw new Error(changedElsewhere);
      editor.view.dispatch(editor.state.tr.setNodeMarkup(position, null, { ...image.attrs, alt: description || null }));
    };
    const insertFile = (at: HeldPosition, file: AttachmentRecord) => {
      const { state } = editor;
      editor.view.dispatch(insertFiles(state, at(state) ?? state.doc.content.size, [file]));
      focusText(editor);
    };
    const insert: InsertActions = {
      file: () => setOpen({ kind: 'add', at: hold(editor.state.selection.to) }),
      equation: () => { void insertEquation(); },
    };
    const events: NoteInput = {
      paste(event) {
        const data = event.clipboardData;
        const pasted = data && pastedFiles({ files: [...data.files], html: data.getData('text/html') });
        if (!pasted || !canChange()) return false;
        addFromDevice(pasted, hold(editor.state.selection.to));
        return true;
      },
      drop(event) {
        const dropped = [...event.dataTransfer?.files ?? []];
        if (!dropped.length) return false;
        // Left to the browser, a dropped file would replace the app's page.
        event.preventDefault();
        const position = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        if (canChange()) addFromDevice(dropped, hold(position ?? editor.state.doc.content.size));
        return true;
      },
      keyDown(event) {
        const { selection } = editor.state;
        if (event.key !== 'Enter' || event.isComposing || !(selection instanceof NodeSelection)) return false;
        if (selection.node.type.name === fileNode) {
          const { files: noteFiles } = latest.current;
          noteFiles.open(noteFiles.find(String(selection.node.attrs.id)));
          return true;
        }
        if (!canChange()) return false;
        if (isEquation(selection.node.type.name)) void editEquation(selection.from);
        else if (selection.node.type.name === 'image') describeImage(selection.from);
        else return false;
        return true;
      },
    };
    return { describeImage, removeImage, removeFile, chooseFile, chooseUpload, addFiles, addFromDevice, insertFile, insertImages, saveEquation, saveDescription, insert, events };
  }, [editor, editEquation, insertEquation, search]);
  useImperativeHandle(input, () => tools.events, [tools]);

  const editing = useMemo<NoteEditing>(() => ({ canEdit, images: noteImages, files, editEquation: position => { void editEquation(position); }, mathAt,
    describeImage: tools.describeImage, removeImage: tools.removeImage, removeFile: tools.removeFile }), [canEdit, files, tools, editEquation, mathAt]);
  const close = () => setOpen(null);
  // An equation left empty in the dialog goes with it. Saving closes the dialog too, once the equation has changed.
  const closeEquation = ({ at, saved, closed }: Extract<Editing, { kind: 'equation' }>) => {
    close();
    const position = editor.isDestroyed ? null : at(editor.state);
    const node = position === null ? null : editor.state.doc.nodeAt(position);
    if (latest.current.canEdit && node && isEquation(node.type.name) && !String(node.attrs.latex).trim()) {
      editor.view.dispatch(editor.state.tr.delete(position!, position! + node.nodeSize));
      closed?.(null);
    } else if (node && saved && node.eq(saved)) closed?.(position);
    else if (!node) closed?.(null);
  };
  const dialogs = <>
    {editor && <FileSearch editor={editor} search={search} moduleId={place.moduleId} onChoose={tools.chooseFile} onUpload={tools.chooseUpload} />}
    <input ref={filePicker} type="file" hidden multiple accept={[...attachmentMimeTypes, '.pdf'].join()} aria-label="Choose files"
      onChange={event => {
        const chosen = [...event.target.files ?? []];
        event.target.value = '';
        if (chosen.length && uploadAt.current) void tools.addFiles(chosen, uploadAt.current);
      }} />
    {open?.kind === 'equation' && <EquationDialog presentation={presentation} inlineOnly={open.inlineOnly} onClose={() => closeEquation(open)}
      equation={open.saved && { latex: String(open.saved.attrs.latex ?? ''), block: open.saved.type.name === 'blockMath' }}
      onSave={equation => tools.saveEquation(open, equation)} />}
    {open?.kind === 'description' && <NameDialog presentation={presentation} title="Image description" label="Description" isOptional
      initialName={String(open.saved.attrs.alt ?? '')} failure={changedElsewhere} onClose={close}
      onSave={description => tools.saveDescription(open, description)} />}
    {open?.kind === 'add' && <AddToNoteDialog presentation={presentation} moduleId={place.moduleId} onClose={close}
      onUpload={chosen => tools.addFromDevice(chosen, open.at)}
      onChoose={file => {
        if (!latest.current.canEdit) return;
        if (fileKind(file.mimeType) === 'image') tools.insertImages(open.at, [file.id]);
        else tools.insertFile(open.at, file);
      }} />}
  </>;
  return { editing, math, insert: tools.insert, dialogs };
}
