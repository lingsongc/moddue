// The Account page's Storage group: how much space files use on this device, with the part kept available offline, how much
// they use in Google Drive, asked of Drive each time the page opens with an account linked, a row to allow Drive files while they aren't allowed, and Clear downloaded files, which removes the copies that are safe to clear and says how much it freed, or why nothing went.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Broom, Cloud, HardDrive, Lock } from '@keyline-icons/react';
import { ListGroup, ListRow } from '../../../components/ListRow/ListRow';
import { showToast } from '../../../components/Toast/toastQueue';
import { useLocalQuery } from '../../../data/localQueries';
import { contentCache } from '../data-access/attachmentStore';
import type { StorageUse } from '../transfers/contentCache';
import { accountConnection } from '../../account/accountConnectionStore';
import { syncNow } from '../../account/syncNowStore';
import type { SyncState } from '../../../sync/drive/syncNow';
import type { AccountState } from '../../../sync/google/accountConnection';
import { formatFileSize } from '../fileListView';
import { connectedDrive } from '../transfers/downloadStore';
import { fileAccessAllowed } from './FileAccessDialog';

type DriveSpace = number | 'checking' | 'failed';
/** What Drive last said, and for which account. not-synced: the account has no data from this device yet. */
type CheckedSpace = { sub: string; space: number | 'failed' | 'not-synced' };

export function FileStorageRows() {
  const { query } = useLocalQuery(['attachments', 'storage'], () => contentCache.usage());
  const driveSpace = useDriveSpace();
  const [clearing, setClearing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const value = query.status !== 'loaded' ? undefined
    : query.value.offlineBytes > 0 ? `${formatFileSize(query.value.totalBytes)} · ${formatFileSize(query.value.offlineBytes)} available offline`
    : formatFileSize(query.value.totalBytes);
  const clear = async () => {
    setClearing(true);
    try {
      const freed = await contentCache.clear();
      showToast({ message: clearedMessage(freed, await contentCache.usage()) });
    } catch {
      showToast({ message: 'Couldn’t clear downloaded files. Try again.', tone: 'error' });
    } finally {
      setClearing(false);
    }
  };
  return <ListGroup title="Storage" headingRef={heading}>
    <ListRow icon={<HardDrive size={20} />} label="Files on this device" value={value} />
    {driveSpace !== null && <DriveSpaceRow space={driveSpace} />}
    <DriveFileAccessRow onFocusLost={() => heading.current?.focus()} />
    <ListRow icon={<Broom size={20} />} label="Clear downloaded files" isPending={clearing} onPress={() => { void clear(); }} />
  </ListGroup>;
}

// Shown only while Drive files are known not to be allowed. Waiting disables it, so afterwards onFocusLost takes the focus.
function DriveFileAccessRow({ onFocusLost }: { onFocusLost(): void }) {
  const account = useSyncExternalStore(accountConnection.subscribe, accountConnection.getState, accountConnection.getState);
  const [asking, setAsking] = useState(false);
  if (account.status !== 'connected' || account.fileAccess !== false) return null;
  const allow = async () => {
    // Before anything is waited for, or the browser blocks Google's window.
    const answering = accountConnection.allowFiles();
    setAsking(true);
    const answer = await answering;
    setAsking(false);
    if (answer.allowed) showToast({ message: fileAccessAllowed(null) });
    else if (answer.message) showToast({ message: answer.message, tone: 'error' });
    requestAnimationFrame(() => { if (document.activeElement === document.body) onFocusLost(); });
  };
  return <ListRow icon={<Lock size={20} />} label="Drive file access" value="Not allowed" isPending={asking} onPress={() => { void allow(); }} />;
}

export function DriveSpaceRow({ space }: { space: DriveSpace }) {
  return <ListRow icon={<Cloud size={20} />} label="Google Drive space"
    value={space === 'checking' ? 'Checking…' : space === 'failed' ? 'Couldn’t check' : formatFileSize(space)} />;
}

/** Null while no account is linked. */
export function driveSpaceShown(account: AccountState, checked: CheckedSpace | null, sync: SyncState['status']): DriveSpace | null {
  if (account.status === 'reconnect') return 'failed';
  if (account.status !== 'connected') return null;
  if (checked?.sub !== account.account.sub) return 'checking';
  if (checked.space !== 'not-synced') return checked.space;
  return sync === 'idle' || sync === 'running' ? 'checking' : 'failed';
}

function useDriveSpace(): DriveSpace | null {
  const account = useSyncExternalStore(accountConnection.subscribe, accountConnection.getState, accountConnection.getState);
  const sub = account.status === 'connected' ? account.account.sub : null;
  // Asked again when a sync ends: it may have uploaded files, or linked a newly connected account's data.
  const sync = useSyncExternalStore(syncNow.subscribe, () => syncNow.getState().status, () => 'idle' as const);
  const syncing = sync === 'running';
  const [checked, setChecked] = useState<CheckedSpace | null>(null);
  useEffect(() => {
    if (sub === null || syncing) return;
    let current = true;
    const load = async (): Promise<CheckedSpace['space']> => {
      const drive = await connectedDrive();
      return drive ? drive.transport.contentBytes(drive.scope) : 'not-synced';
    };
    load().catch(() => 'failed' as const).then(space => { if (current) setChecked({ sub, space }); });
    return () => { current = false; };
  }, [sub, syncing]);
  return driveSpaceShown(account, checked, sync);
}

/** What Clear downloaded files reports, given what it freed and the storage left afterwards. */
export function clearedMessage(freed: number, after: StorageUse): string {
  if (freed) return `Cleared ${formatFileSize(freed)}.`;
  return after.onlyHereBytes ? 'Nothing to clear. Files that aren’t in Google Drive yet stay on this device.' : 'Nothing to clear.';
}
