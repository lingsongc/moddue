// The Files section of a task, event or note: the files linked to it as file rows that open, download or are removed from it (which
// only removes the link), and Add file, a checklist of its module's and General's files with New file to add and link one.
import { useEffect, useReducer, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { attachmentRepository, linkRepository, transferProgress } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { attachmentMimeTypes, fileKind } from '../domain/attachment';
import type { Place } from '../../../sync/placement';
import type { LinkSource } from '../domain/contentLink';
import { addFileProblem, formatFileSize } from '../fileListView';
import { saveCopyLabel } from '../saveFileCopy';
import { useFiles } from '../useFiles';
import { useLinkedFiles } from '../useLinkedFiles';
import { ChecklistDialog } from './ChecklistDialog';
import { FileGrid, FileRow } from './FileRow';
import { useFileActions } from './useFileActions';
import styles from './FileList.module.css';

/** A new file goes to the source's own place: folderId is null at the module's top level. */
type LinkedFilesProps = { source: LinkSource; moduleId: string | null; folderId?: string | null; presentation: Presentation; isDisabled: boolean };
type AddFilesDialogProps = { source: LinkSource; moduleId: string | null; folderId?: string | null; presentation: Presentation; linked: ReadonlySet<string>; onClose(): void };
const linkProblem = 'Couldn’t change links. Try again.';

export function LinkedFiles({ source, moduleId, folderId, presentation, isDisabled }: LinkedFilesProps) {
  const { query, retry } = useLinkedFiles(source);
  const actions = useFileActions(presentation);
  const [adding, setAdding] = useState(false);
  // Live upload and download progress isn't stored with the files, so the rows redraw when it moves.
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => transferProgress.subscribe(redraw), []);
  // Removing the last row takes the grid away with it, so focus moves to Add file. React Aria handles the other rows.
  const removing = useRef<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const files = query.status === 'loaded' ? query.value.files : [];
  const connected = query.status !== 'loaded' || query.value.connected;

  useEffect(() => {
    const removedId = removing.current;
    if (!removedId || files.some(file => file.attachment.id === removedId)) return;
    removing.current = null;
    if (files.length > 0 || (document.activeElement && document.activeElement !== document.body)) return;
    section.current?.querySelector<HTMLElement>('[data-add-file]')?.focus();
  }, [files]);

  const removeLink = async (file: ListedFile) => {
    actions.setProblem(null);
    removing.current = file.attachment.id;
    try {
      await linkRepository.unlink(source, file.attachment.id);
    } catch {
      removing.current = null;
      actions.setProblem(linkProblem);
    }
  };

  return <section ref={section} className={styles.files} aria-labelledby={`files-${source.type}-${source.id}`}>
    <div className={styles.heading}>
      <h3 id={`files-${source.type}-${source.id}`}>Files</h3>
      <Button variant="plain" icon={<Plus />} isDisabled={isDisabled || query.status !== 'loaded'} data-add-file
        onPress={() => setAdding(true)}>Add file</Button>
    </div>
    {actions.problem && <InlineNotice tone="error" announcement="assertive">{actions.problem}</InlineNotice>}
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Try again</Button>}>Couldn’t load files.</InlineNotice>}
    {query.status === 'loaded' && files.length === 0 && <p className={styles.empty}>No files linked</p>}
    {files.length > 0 && <FileGrid label="Linked files">
      {files.map(file => <FileRow key={file.attachment.id} file={file} connected={connected} onOpen={() => { void actions.open(file); }}
        menu={[{ id: 'open', label: 'Open' }, { id: 'download', label: saveCopyLabel }, { id: 'remove', label: `Remove from ${source.type}` }]}
        onAction={action => {
          if (action === 'open') void actions.open(file);
          else if (action === 'download') void actions.saveCopies([file]);
          else void removeLink(file);
        }} />)}
    </FileGrid>}
    {actions.dialogs}
    {adding && <AddFilesDialog source={source} moduleId={moduleId} folderId={folderId} presentation={presentation}
      linked={new Set(files.map(file => file.attachment.id))} onClose={() => setAdding(false)} />}
  </section>;
}

export function AddFilesDialog({ source, moduleId, folderId, presentation, linked, onClose }: AddFilesDialogProps) {
  const folder = useFiles(moduleId).query;
  const general = useFiles(null).query;
  const [problem, setProblem] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // A second choice made while files are still saving is ignored, so one press never adds a file twice.
  const busy = useRef(false);
  const files = [...folder.status === 'loaded' ? folder.value.files : [],
    ...moduleId !== null && general.status === 'loaded' ? general.value.files : []];
  const items = files.map(file => ({ id: file.attachment.id, label: file.attachment.filename, detail: fileDetail(file) }));

  const toggle = async (id: string, on: boolean) => {
    setProblem(null);
    try {
      await (on ? linkRepository.link(source, id) : linkRepository.unlink(source, id));
    } catch {
      setProblem(linkProblem);
    }
  };
  const addNew = async (chosen: readonly File[]) => {
    if (busy.current || chosen.length === 0) return;
    busy.current = true;
    setCreating(true);
    setProblem(null);
    try {
      setProblem(await addFilesAndLink(chosen, { moduleId, folderId }, source));
    } finally {
      busy.current = false;
      setCreating(false);
    }
  };

  return <ChecklistDialog presentation={presentation} title="Add files" searchLabel="Search files" items={items} checked={linked}
    emptyText={folder.status === 'loading' ? 'Loading…' : 'No files in this folder yet'} noMatchText="No files match" problem={problem}
    footerStart={<FileTrigger acceptedFileTypes={[...attachmentMimeTypes, '.pdf', '.png', '.jpg', '.jpeg', '.webp']} allowsMultiple
      onSelect={list => { void addNew(list ? [...list] : []); }}>
      <Button variant="tonal" icon={<Plus />} isPending={creating}>New file</Button>
    </FileTrigger>}
    onToggle={(id, on) => { void toggle(id, on); }} onClose={onClose} />;
}

/** Adds each file to the folder and links it, returning what went wrong, if anything. A file added but not linked says so,
 *  since adding it again would make a second copy. */
export async function addFilesAndLink(chosen: readonly File[], place: Place, source: LinkSource): Promise<string | null> {
  for (const file of chosen) {
    let id: string;
    try {
      id = (await attachmentRepository.add({ id: crypto.randomUUID(), ...place, filename: file.name, contents: file })).attachment.id;
    } catch (error) {
      return addFileProblem(error);
    }
    try {
      await linkRepository.link(source, id);
    } catch {
      return `${file.name} was added to the folder, but couldn’t be linked. Add it from the list instead.`;
    }
  }
  return null;
}

function fileDetail(file: ListedFile): string {
  return `${fileKind(file.attachment.mimeType) === 'pdf' ? 'PDF' : 'Image'} · ${formatFileSize(file.attachment.byteSize)}`;
}
