// One file's row in a React Aria GridList: its icon, name and meta (size, when added, links, and how its upload or
// download stands), opening the file when pressed or on Enter, with its menu beside it. The folder's list and a task's or
// event's Files section share it, through FileGrid.
import { GridList, GridListItem, Text } from 'react-aria-components';
import type { ReactNode } from 'react';
import { CircleArrowDown, FileImage, FileText } from '@keyline-icons/react';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { transferProgress } from '../data-access/attachmentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { fileKind } from '../domain/attachment';
import { formatFileSize } from '../fileListView';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './FileList.module.css';

export type FileMenuItem = { id: string; label: string; isDestructive?: boolean };
type FileRowProps = {
  file: ListedFile;
  connected: boolean;
  menu: FileMenuItem[];
  onOpen(): void;
  onAction(id: string): void;
  mode?: NotesDisplayMode;
};
const addedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The grid that holds file rows: one Tab stop, Up and Down between rows. React Aria moves focus to the next row, or the
 *  previous one, when the focused row goes; the lists only handle the last row going. */
export function FileGrid({ label, children, mode = 'list' }: { label: string; children: ReactNode; mode?: NotesDisplayMode }) {
  return <GridList className={styles.list} aria-label={label} data-view={mode} layout={mode === 'grid' ? 'grid' : 'stack'}>{children}</GridList>;
}

export function FileRow({ file, connected, menu, onOpen, onAction, mode = 'list' }: FileRowProps) {
  return <GridListItem id={file.attachment.id} textValue={file.attachment.filename} className={`${styles.row} ${rowStyles.surface}`}
    data-view={mode} onAction={onOpen}>
    <span className={styles.open}>
      <span className={styles.icon} aria-hidden="true">{file.version && fileKind(file.version.mimeType) === 'image' ? <FileImage /> : <FileText />}</span>
      <span className={styles.name}>{file.attachment.filename}</span>
      <Text slot="description" className={styles.meta}>
        {describe(file, connected)}
        {file.availableOffline && <span className={styles.offline} role="img" aria-label="Available offline"><CircleArrowDown size={14} aria-hidden="true" /></span>}
      </Text>
    </span>
    <span className={styles.fileMenu}>
      <ActionMenu triggerLabel={`Actions for ${file.attachment.filename}`} triggerStyle="plain" triggerSize={mode === 'grid' ? 'small' : 'default'} items={menu} onAction={onAction} />
    </span>
  </GridListItem>;
}

function describe(file: ListedFile, connected: boolean): string {
  if (!file.version) return 'Not on this device';
  const parts = [formatFileSize(file.version.byteSize), `Added ${addedDate.format(new Date(file.version.createdAt))}`];
  if (file.links > 0) parts.push(file.links === 1 ? '1 link' : `${file.links} links`);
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
