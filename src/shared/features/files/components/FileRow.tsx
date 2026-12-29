// One file's row in a React Aria GridList: its icon, name and meta (size, when added, links, and how its upload or
// download stands), opening the file when pressed or on Enter, with its menu beside it. The folder's list and a task's or
// event's Files section share it, through FileGrid.
import { GridList, type GridListProps } from 'react-aria-components';
import type { ReactNode } from 'react';
import { CircleArrowDown } from '@keyline-icons/react';
import { Image, FilePdf } from '@keyline-icons/react/fill';
import { ActionMenu, type ActionMenuItem } from '../../../components/ActionMenu/ActionMenu';
import { transferProgress } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { fileKind } from '../domain/attachment';
import { formatFileSize } from '../fileListView';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import type { Found } from '../../notes/components/MarkedText';
import { FileItem } from './FileItem';
import styles from './FileList.module.css';

export type FileMenuItem = ActionMenuItem;
type FileRowProps = {
  /** Its key in the list, when it isn't the file's ID. */
  id?: string;
  isCut?: boolean;
  found?: Found;
  file: ListedFile;
  connected: boolean;
  menu: FileMenuItem[];
  /** Shown for an image in place of its icon. */
  thumbnail?: ReactNode;
  onOpen(): void;
  onAction(id: string): void;
  mode?: NotesDisplayMode;
};
const addedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export type FileGridProps = { label: string; children: ReactNode; mode?: NotesDisplayMode }
  & Pick<GridListProps<object>, 'selectionMode' | 'selectionBehavior' | 'selectedKeys' | 'onSelectionChange' | 'dragAndDropHooks'>;

/** The grid that holds file rows: one Tab stop, Up and Down between rows. React Aria moves focus to the next row, or the
 *  previous one, when the focused row goes; the lists only handle the last row going. */
export function FileGrid({ label, children, mode = 'list', ...grid }: FileGridProps) {
  return <GridList {...grid} className={styles.list} aria-label={label} data-view={mode} layout={mode === 'grid' ? 'grid' : 'stack'}>{children}</GridList>;
}

export function FileRow({ id, isCut, found, file, connected, menu, thumbnail, onOpen, onAction, mode = 'list' }: FileRowProps) {
  const details = [file.links > 0 ? `${file.links} ${file.links === 1 ? 'link' : 'links'}` : null,
    transferState(file, connected)].filter(Boolean).join(' · ');
  return <FileItem id={id ?? file.attachment.id} isCut={isCut} found={found} name={file.attachment.filename} mode={mode} onOpen={onOpen}
    icon={fileKind(file.attachment.mimeType) !== 'image' ? <FilePdf size={20} /> : thumbnail ?? <Image size={20} />}
    description={describe(file, connected)} meta={mode === 'grid' ? addedDate.format(new Date(file.attachment.createdAt)) : <>
        <span className={styles.size}>{formatFileSize(file.attachment.byteSize)}</span>
        <span className={styles.separator}> · </span>
        <span className={styles.added}>{`Added ${addedDate.format(new Date(file.attachment.createdAt))}`}</span>
        <span className={styles.separator}>{details || file.availableOffline ? ' · ' : ''}</span>
        <span className={styles.details}>{details}
          {file.availableOffline && <span className={styles.offline} role="img" aria-label="Available offline"><CircleArrowDown size={14} aria-hidden="true" /></span>}
        </span>
    </>} menu={
      <ActionMenu triggerLabel={`Actions for ${file.attachment.filename}`} triggerStyle="plain" triggerSize={mode === 'grid' ? 'small' : 'default'} items={menu} onAction={onAction} />
    } />;
}

function describe(file: ListedFile, connected: boolean): string {
  const parts = [formatFileSize(file.attachment.byteSize), `Added ${addedDate.format(new Date(file.attachment.createdAt))}`];
  if (file.links > 0) parts.push(`${file.links} ${file.links === 1 ? 'link' : 'links'}`);
  const state = transferState(file, connected);
  if (state) parts.push(state);
  if (file.availableOffline) parts.push('Available offline');
  return parts.join(' · ');
}

// How the file's contents stand: downloading, waiting, out of space or badly downloaded when kept offline with Google
// connected, or not here; or the upload's progress, wait or failure.
function transferState(file: ListedFile, connected: boolean): string | null {
  const live = transferProgress.get(file.attachment.contentRef);
  const percent = live ? `${Math.round(live.fraction * 100)}%` : '';
  if (!file.onDevice) {
    if (live?.direction === 'down') return `Downloading ${percent}`;
    if (!file.availableOffline || !connected) return 'Not on this device';
    if (transferProgress.noSpace(file.attachment.contentRef)) return 'Not enough space to keep offline';
    if (transferProgress.badDownload(file.attachment.contentRef)) return 'Couldn’t download correctly';
    return transferProgress.waitingForWifi() ? 'Waiting for Wi‑Fi' : 'Waiting to download';
  }
  const { transfer } = file;
  if (transfer.kind === 'failed') return transfer.quota ? 'Upload failed · Drive storage is full' : 'Upload failed';
  if (transfer.kind !== 'waiting') return null;
  if (live?.direction === 'up') return `Uploading ${percent}`;
  return transferProgress.waitingForWifi() ? 'Waiting for Wi‑Fi' : 'Waiting to upload';
}
