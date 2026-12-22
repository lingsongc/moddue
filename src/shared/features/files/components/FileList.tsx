// A folder's files: Add file (with dropping on the web view) and the folder's menu, a name search and a type filter, and
// a row for each file that opens it, with Open, Download, Link to…, Rename and Delete in its menu, Retry upload when its
// upload failed, and Available offline for the file or the whole folder. With a Google account linked, a file or the folder
// can be saved to Google Drive and files added from it. Rows show whether a file is available offline,
// how many tasks and events link to it and how its upload or download stands. Delete offers Restore in a toast.
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { DropZone, FileTrigger, isFileDropItem, type DropItem } from 'react-aria-components';
import { Plus } from '@keyline-icons/react';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { SearchBar } from '../../../components/Fields/SearchBar';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { attachmentRepository, transferProgress } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { attachmentMimeTypes } from '../domain/attachment';
import { fileListView, addFileProblem, type FileFilter } from '../fileListView';
import { saveCopyLabel } from '../saveFileCopy';
import { useFiles } from '../useFiles';
import { setNotesFileView, useNotesFileView, setNotesFolderView, useNotesFolderView, type NotesDisplayMode } from '../../../shell/devicePreferences';
import { NotesViewTabs } from './NotesViewTabs';
import { DriveCopyStatus, useDriveBusy } from './DriveCopyStatus';
import { FileGrid, FileRow } from './FileRow';
import { useDriveActions } from './useDriveActions';
import { useFileActions } from './useFileActions';
import styles from './FileList.module.css';

type FileListProps = {
  /** The module whose files are listed, or null for General. */
  moduleId: string | null;
  presentation: Presentation;
  /** A heading for the section; a folder page leaves it out because the page title names the folder. */
  title?: string;
  viewChoice?: boolean;
  overview?(mode: NotesDisplayMode): ReactNode;
};
const kindOptions = [{ id: 'pdf', label: 'PDFs' }, { id: 'image', label: 'Images' }];

export function FileList({ moduleId, presentation, title, viewChoice = false, overview }: FileListProps) {
  const { query, retry } = useFiles(moduleId);
  const savedMode = useNotesFileView();
  const overviewMode = useNotesFolderView();
  const mode = overview ? overviewMode : viewChoice ? savedMode : 'list';
  const [filter, setFilter] = useState<FileFilter>({ query: '', kinds: [] });
  const [adding, setAdding] = useState(false);
  const actions = useFileActions(presentation);
  const drive = useDriveActions(presentation, { moduleId, name: query.status === 'loaded' ? query.value.name : 'General' });
  const copying = useDriveBusy();
  const { problem, setProblem } = actions;
  // Live upload and download progress isn't stored with the files, so the rows redraw when it moves.
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => transferProgress.subscribe(redraw), []);
  // A second choice made while files are still saving is ignored, so one press never adds a file twice.
  const busy = useRef(false);
  // Deleting the last shown row takes the grid away with it, so focus moves to Add file. React Aria handles the other rows.
  const removing = useRef<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const canDrop = presentation === 'dialog';

  const add = async (chosen: readonly File[]) => {
    if (busy.current || chosen.length === 0) return;
    busy.current = true;
    setAdding(true);
    setProblem(null);
    try {
      for (const file of chosen) {
        await attachmentRepository.add({ id: crypto.randomUUID(), moduleId, filename: file.name, contents: file });
      }
    } catch (error) {
      setProblem(addFileProblem(error));
    } finally {
      busy.current = false;
      setAdding(false);
    }
  };
  const drop = async (items: DropItem[]) => {
    const files = await Promise.all(items.filter(isFileDropItem).map(item => item.getFile()));
    await add(files);
  };
  const remove = async (file: ListedFile) => {
    const name = file.attachment.filename;
    removing.current = file.attachment.id;
    try {
      await attachmentRepository.remove(file.attachment.id);
      showToast({ message: `${name} moved to bin.`, action: { label: 'Restore', onPress: () => {
        attachmentRepository.restore(file.attachment.id).catch(() => showToast({ message: `Couldn’t restore ${name}. Try again.`, tone: 'error' }));
      } } });
    } catch {
      removing.current = null;
      setProblem(`Couldn’t delete ${name}. Try again.`);
    }
  };

  const addButton = <FileTrigger acceptedFileTypes={[...attachmentMimeTypes, '.pdf', '.png', '.jpg', '.jpeg', '.webp']} allowsMultiple onSelect={list => { void add(list ? [...list] : []); }}>
    <Button variant="tonal" icon={<Plus />} isPending={adding} data-add-file>Add file</Button>
  </FileTrigger>;
  const files = query.status === 'loaded' ? query.value.files : [];
  const folderOffline = query.status === 'loaded' && query.value.availableOffline;
  const connected = query.status !== 'loaded' || query.value.connected;
  const linked = query.status === 'loaded' && query.value.connected;
  const shown = fileListView(files, filter);

  useEffect(() => {
    const removedId = removing.current;
    if (!removedId || files.some(file => file.attachment.id === removedId)) return;
    removing.current = null;
    if (shown.length > 0 || (document.activeElement && document.activeElement !== document.body)) return;
    section.current?.querySelector<HTMLElement>('[data-add-file]')?.focus();
  }, [shown]);

  const folderActions = <div className={styles.actions}>
    {addButton}
    <ActionMenu triggerLabel="Folder actions" triggerStyle="plain" isDisabled={query.status !== 'loaded'}
      items={[...linked ? [{ id: 'add-from-drive', label: 'Add from Google Drive', isDisabled: copying },
        { id: 'save-to-drive', label: 'Save folder to Google Drive', isDisabled: copying || files.length === 0 }] : [],
        { id: 'offline', label: folderOffline ? 'Remove offline access' : 'Make available offline' }]}
      onAction={action => {
        if (action === 'add-from-drive') drive.addFromDrive();
        else if (action === 'save-to-drive') drive.saveFolder(files);
        else void actions.setOffline({ kind: 'folder', moduleId }, !folderOffline);
      }} />
  </div>;

  const controls = query.status === 'loaded' && files.length > 0 ? <div className={styles.controls} data-toolbar={viewChoice || undefined}>
    <div className={styles.search}>
      <SearchBar placeholder="Search files" value={filter.query} onChange={text => setFilter(current => ({ ...current, query: text }))} />
    </div>
      {!overview && <FilterChips label="File type" selectionMode="multiple" selectedKeys={filter.kinds}
        onSelectionChange={keys => setFilter(current => ({ ...current,
          kinds: [...keys].filter((key): key is 'pdf' | 'image' => key === 'pdf' || key === 'image') }))} options={kindOptions} />}
    </div> : null;
  const body = <>
    {overview?.(mode)}
    {!viewChoice && controls}
    {query.status === 'loaded' && files.length === 0 && <p className={styles.empty}>No files yet</p>}
    {query.status === 'loaded' && files.length > 0 && shown.length === 0 && <p className={styles.empty}>No files match</p>}
    {shown.length > 0 && <FileGrid label="Files" mode={mode}>
      {shown.map(file => <FileRow key={file.attachment.id} mode={mode} file={file} connected={connected} onOpen={() => { void actions.open(file); }}
        menu={[{ id: 'open', label: 'Open' }, { id: 'download', label: saveCopyLabel },
          ...linked ? [{ id: 'save-to-drive', label: 'Save to Google Drive', isDisabled: copying }] : [], { id: 'link', label: 'Link to…' },
          ...file.transfer.kind === 'failed' ? [{ id: 'retry', label: 'Retry upload' }] : [],
          ...file.availableOffline === 'folder' ? [] : [{ id: 'offline', label: file.availableOffline ? 'Remove offline access' : 'Make available offline' }],
          { id: 'rename', label: 'Rename' }, { id: 'delete', label: 'Delete', isDestructive: true }]}
        onAction={action => {
          if (action === 'open') void actions.open(file);
          else if (action === 'download') void actions.saveCopy(file);
          else if (action === 'save-to-drive') drive.saveFile(file);
          else if (action === 'link') actions.linkTo(file);
          else if (action === 'retry') void actions.retryUpload(file);
          else if (action === 'offline') void actions.setOffline({ kind: 'file', id: file.attachment.id }, !file.availableOffline);
          else if (action === 'rename') actions.rename(file);
          else void remove(file);
        }} />)}
    </FileGrid>}
  </>;

  const content = <section ref={section} className={styles.files} aria-label={overview ? 'Notes browser' : title ?? 'Files'}>
    {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
    <DriveCopyStatus returnFocus={() => section.current?.querySelector<HTMLElement>('[aria-label="Folder actions"]')?.focus()} />
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Try again</Button>}>Couldn’t load files.</InlineNotice>}
    {viewChoice ? <>
      {title && <h2>{title}</h2>}
      <NotesViewTabs label={overview ? 'Notes view' : 'File view'} mode={mode} onModeChange={overview ? setNotesFolderView : setNotesFileView} controls={controls} actions={folderActions} continuous={Boolean(overview)}>{body}</NotesViewTabs>
    </> : <>
      <div className={styles.heading}>{title && <h2>{title}</h2>}{folderActions}</div>
      {body}
    </>}
    {actions.dialogs}
    {drive.dialog}
  </section>;

  return canDrop
    ? <DropZone className={styles.drop} aria-label="Drop files to add" isDisabled={adding} onDrop={event => { void drop(event.items); }}>{content}</DropZone>
    : content;
}
