// A folder's files: Add file (with dropping on the web view) and the folder's menu, a name search and a type filter, and
// a row for each file that opens it, with Open, Rename and Delete in its menu, Retry upload when its upload failed, and
// Available offline for the file or the whole folder. Rows show whether a file is available offline and how its upload or
// download stands. Delete offers Restore in a toast; downloading on mobile data asks first.
import { useEffect, useReducer, useRef, useState } from 'react';
import { Button as AriaButton, DropZone, FileTrigger, isFileDropItem, type DropItem } from 'react-aria-components';
import { CircleArrowDown, FileImage, FileText, Plus } from '@keyline-icons/react';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { showToast } from '../../../components/Toast/toastQueue';
import { attachmentRepository, transferProgress } from '../data-access/attachmentStore';
import type { ListedFile, OfflineTarget } from '../data-access/attachmentRepository';
import { StorageFullError } from '../data-access/attachmentContentStore';
import { attachmentMimeTypes, fileKind } from '../domain/attachment';
import { fileListView, focusAfterRemoval, formatFileSize, type FileFilter } from '../fileListView';
import { openFile, openFileMessages } from '../openFile';
import { useFiles } from '../useFiles';
import { DownloadConfirmDialog } from './DownloadConfirmDialog';
import { ImagePreview } from './ImagePreview';
import { RenameFileDialog } from './RenameFileDialog';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './FileList.module.css';

type FileListProps = {
  /** The module whose files are listed, or null for General. */
  moduleId: string | null;
  presentation: Presentation;
  /** A heading for the section; a folder page leaves it out because the page title names the folder. */
  title?: string;
};
const kindOptions = [{ id: 'all', label: 'All' }, { id: 'pdf', label: 'PDFs' }, { id: 'image', label: 'Images' }];
const addedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function FileList({ moduleId, presentation, title }: FileListProps) {
  const { query, retry } = useFiles(moduleId);
  const [filter, setFilter] = useState<FileFilter>({ query: '', kind: 'all' });
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ name: string; src: string; release(): void } | null>(null);
  const [renaming, setRenaming] = useState<ListedFile | null>(null);
  const [confirming, setConfirming] = useState<ListedFile | null>(null);
  // Live upload and download progress isn't stored with the files, so the rows redraw when it moves.
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => transferProgress.subscribe(redraw), []);
  // A second choice made while files are still saving is ignored, so one press never adds a file twice.
  const busy = useRef(false);
  // Deleting a row unmounts its menu button, so focus moves to the next file, or to Add file when none is left.
  const refocus = useRef<{ removedId: string; target: string | null } | null>(null);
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
      setProblem(addProblem(error));
    } finally {
      busy.current = false;
      setAdding(false);
    }
  };
  const drop = async (items: DropItem[]) => {
    const files = await Promise.all(items.filter(isFileDropItem).map(item => item.getFile()));
    await add(files);
  };
  const open = async (file: ListedFile, confirmed = false) => {
    setProblem(null);
    const result = await openFile(file, { confirmed });
    if (result.outcome === 'preview') setPreview({ name: file.attachment.filename, src: result.src, release: result.release });
    else if (result.outcome === 'confirm') setConfirming(file);
    else if (result.outcome !== 'opened') setProblem(openFileMessages[result.outcome]);
  };
  const retryUpload = async (file: ListedFile) => {
    setProblem(null);
    try {
      await attachmentRepository.retryUpload(file.attachment.id);
    } catch {
      setProblem(`Couldn’t retry uploading ${file.attachment.filename}. Try again.`);
    }
  };
  const setOffline = async (target: OfflineTarget, on: boolean) => {
    setProblem(null);
    try {
      await attachmentRepository.setAvailableOffline(target, on);
    } catch {
      setProblem('Couldn’t change offline access. Try again.');
    }
  };
  const remove = async (file: ListedFile) => {
    const name = file.attachment.filename;
    const removedId = file.attachment.id;
    refocus.current = { removedId, target: focusAfterRemoval(shown.map(item => item.attachment.id), removedId) };
    try {
      await attachmentRepository.remove(file.attachment.id);
      showToast({ message: `${name} moved to bin.`, action: { label: 'Restore', onPress: () => {
        attachmentRepository.restore(file.attachment.id).catch(() => showToast({ message: `Couldn’t restore ${name}. Try again.`, tone: 'error' }));
      } } });
    } catch {
      refocus.current = null;
      setProblem(`Couldn’t delete ${name}. Try again.`);
    }
  };

  const addButton = <FileTrigger acceptedFileTypes={[...attachmentMimeTypes, '.pdf', '.png', '.jpg', '.jpeg', '.webp']} allowsMultiple onSelect={list => { void add(list ? [...list] : []); }}>
    <Button variant="tonal" icon={<Plus />} isPending={adding}>Add file</Button>
  </FileTrigger>;
  const files = query.status === 'loaded' ? query.value.files : [];
  const folderOffline = query.status === 'loaded' && query.value.availableOffline;
  const connected = query.status !== 'loaded' || query.value.connected;
  const shown = fileListView(files, filter);

  useEffect(() => {
    const pending = refocus.current;
    if (!pending || shown.some(file => file.attachment.id === pending.removedId)) return;
    refocus.current = null;
    // Leave focus alone if the person already moved it, such as to the toast's Restore.
    if (document.activeElement && document.activeElement !== document.body) return;
    const row = pending.target ? section.current?.querySelector<HTMLElement>(`[data-file-id="${pending.target}"] button`) : null;
    (row ?? section.current?.querySelector<HTMLElement>('button'))?.focus();
  }, [shown]);

  const content = <section ref={section} className={styles.files} aria-label={title ?? 'Files'}>
    <div className={styles.heading}>
      {title && <h2>{title}</h2>}
      <div className={styles.actions}>
        {addButton}
        <ActionMenu triggerLabel="Folder actions" triggerStyle="plain" isDisabled={query.status !== 'loaded'}
          items={[{ id: 'offline', label: folderOffline ? 'Remove offline access' : 'Make available offline' }]}
          onAction={() => { void setOffline({ kind: 'folder', moduleId }, !folderOffline); }} />
      </div>
    </div>
    {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Try again</Button>}>Couldn’t load files.</InlineNotice>}
    {query.status === 'loaded' && files.length > 0 && <div className={styles.controls}>
      <TextField label="Search files" isRequired={false} value={filter.query} onChange={text => setFilter(current => ({ ...current, query: text }))} />
      <FilterChips label="File type" selectionMode="single" disallowEmptySelection selectedKeys={[filter.kind]}
        onSelectionChange={keys => setFilter(current => ({ ...current, kind: ([...keys][0] ?? 'all') as FileFilter['kind'] }))} options={kindOptions} />
    </div>}
    {query.status === 'loaded' && files.length === 0 && <p className={styles.empty}>No files yet</p>}
    {query.status === 'loaded' && files.length > 0 && shown.length === 0 && <p className={styles.empty}>No files match</p>}
    {shown.length > 0 && <ul className={styles.list}>
      {shown.map(file => <li key={file.attachment.id} className={styles.row} data-file-id={file.attachment.id}>
        <AriaButton className={`${styles.open} ${rowStyles.surface}`} onPress={() => { void open(file); }}>
          <span className={styles.icon} aria-hidden="true">{file.version && fileKind(file.version.mimeType) === 'image' ? <FileImage /> : <FileText />}</span>
          <span className={styles.name}>{file.attachment.filename}</span>
          <span className={styles.meta}>
            {describe(file, connected)}
            {file.availableOffline && <span className={styles.offline} role="img" aria-label="Available offline"><CircleArrowDown size={14} aria-hidden="true" /></span>}
          </span>
        </AriaButton>
        <ActionMenu triggerLabel={`Actions for ${file.attachment.filename}`} triggerStyle="plain"
          items={[{ id: 'open', label: 'Open' }, ...file.transfer.kind === 'failed' ? [{ id: 'retry', label: 'Retry upload' }] : [],
            ...file.availableOffline === 'folder' ? [] : [{ id: 'offline', label: file.availableOffline ? 'Remove offline access' : 'Make available offline' }],
            { id: 'rename', label: 'Rename' }, { id: 'delete', label: 'Delete', isDestructive: true }]}
          onAction={action => {
            if (action === 'open') void open(file);
            else if (action === 'retry') void retryUpload(file);
            else if (action === 'offline') void setOffline({ kind: 'file', id: file.attachment.id }, !file.availableOffline);
            else if (action === 'rename') setRenaming(file);
            else void remove(file);
          }} />
      </li>)}
    </ul>}
    {preview && <ImagePreview presentation={presentation} name={preview.name} src={preview.src}
      onClose={() => { preview.release(); setPreview(null); }} />}
    {renaming && <RenameFileDialog presentation={presentation} file={renaming} onClose={() => setRenaming(null)} />}
    <DownloadConfirmDialog presentation={presentation}
      request={confirming?.version ? { name: confirming.attachment.filename, size: confirming.version.byteSize } : null}
      onCancel={() => setConfirming(null)} onDownload={() => {
        const file = confirming;
        setConfirming(null);
        if (file) void open(file, true);
      }} />
  </section>;

  return canDrop
    ? <DropZone className={styles.drop} aria-label="Drop files to add" isDisabled={adding} onDrop={event => { void drop(event.items); }}>{content}</DropZone>
    : content;
}

function describe(file: ListedFile, connected: boolean): string {
  if (!file.version) return 'Not on this device';
  const kind = fileKind(file.version.mimeType) === 'pdf' ? 'PDF' : 'Image';
  const parts = [kind, formatFileSize(file.version.byteSize), `Added ${addedDate.format(new Date(file.version.createdAt))}`];
  const state = transferState(file, connected);
  return (state ? [...parts, state] : parts).join(' · ');
}

// How the file's contents stand: downloading, waiting, out of space or badly downloaded when kept offline with Google
// connected, or not here; or the upload's progress, wait or failure.
function transferState(file: ListedFile, connected: boolean): string | null {
  const live = file.version ? transferProgress.get(file.version.contentRef) : null;
  const percent = live ? `${Math.round(live.fraction * 100)}%` : '';
  if (!file.onDevice) {
    if (live?.direction === 'down') return `Downloading ${percent}`;
    if (!file.availableOffline || !file.version || !connected) return 'Not on this device';
    if (transferProgress.noSpace(file.version.contentRef)) return 'Not enough space to keep offline';
    if (transferProgress.badDownload(file.version.contentRef)) return 'Couldn’t download correctly';
    return transferProgress.waitingForWifi() ? 'Waiting for Wi‑Fi' : 'Waiting to download';
  }
  const { transfer } = file;
  if (transfer.kind === 'failed') return transfer.quota ? 'Upload failed · Drive storage is full' : 'Upload failed';
  if (transfer.kind !== 'waiting') return null;
  if (live?.direction === 'up') return `Uploading ${percent}`;
  return transferProgress.waitingForWifi() ? 'Waiting for Wi‑Fi' : 'Waiting to upload';
}

function addProblem(error: unknown): string {
  if (error instanceof StorageFullError) return error.message;
  if (error instanceof Error && /^(Moddue can add|Files can be up to|This file is empty)/.test(error.message)) return error.message;
  return 'Couldn’t add this file. Try again.';
}
