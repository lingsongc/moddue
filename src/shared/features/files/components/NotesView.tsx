// One Notes browser with a shared toolbar and display choice for module folders and unassigned files.
import { Button } from 'react-aria-components';
import type { CSSProperties } from 'react';
import { Folder } from '@keyline-icons/react/fill';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { useAllFiles } from '../useFiles';
import { moduleColourValue } from '../../timetable/timetableDraft';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import { FileItem } from './FileItem';
import { FileGrid } from './FileRow';
import { FileList } from './FileList';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './NotesView.module.css';

/** Opens a folder: a module's ID, or null for General. */
type NotesViewProps = { onOpenFolder(moduleId: string | null): void; presentation: Presentation };

export function NotesView({ onOpenFolder, presentation }: NotesViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const { query } = useAllFiles();

  const files = query.status === 'loaded' ? query.value : null;
  const count = (moduleId: string | null) => {
    if (!files) return undefined;
    const total = files.filter(file => file.attachment.moduleId === moduleId).length;
    return total === 1 ? '1 file' : `${total} files`;
  };
  const modules = timetable.status === 'loaded' ? timetable.saved?.modules ?? [] : [];
  const folders = modules.map(({ record }) => ({ ...record, label: moduleLabel(record) }));
  const renderFolders = (mode: NotesDisplayMode) => <>
    {timetable.status === 'loading' && <p role="status">Loading notes…</p>}
    {timetable.status === 'failed' && <InlineNotice tone="error">Couldn’t open your module folders on this device. Reload to try again.</InlineNotice>}
    {folders.length > 0 && <div className={styles.foldersSection}>
      {mode === 'list' ? <FileGrid label={academicText('Folders')}>
        {folders.map(folder => <FileItem key={folder.id} id={folder.id} name={folder.label}
          icon={<Folder size={20} color={moduleColourValue(folder.colour)} />} description={count(folder.id) ?? ''}
          meta={<span>{count(folder.id)}</span>} onOpen={() => onOpenFolder(folder.id)} />)}
      </FileGrid> : <ul className={styles.folders} data-view={mode} aria-label={academicText('Folders')}>
      {folders.map(folder => {
        const fileCount = count(folder.id);
        const colour = { '--folder-colour': moduleColourValue(folder.colour) } as CSSProperties;
        return <li key={folder.id} style={colour}>
            <Button className={`${styles.folderButton} ${rowStyles.surface} ${rowStyles.tile}`} onPress={() => onOpenFolder(folder.id)}
              aria-label={[folder.label, fileCount].filter(Boolean).join(', ')}>
              <span className={styles.artwork} aria-hidden="true">
                <Folder className={styles.folderIcon} />
                <span className={styles.folderTitle}>{folder.name ?? folder.code}</span>
                <span className={styles.fileCount}>{fileCount}</span>
              </span>
              {folder.code && <span className={styles.folderCode} aria-hidden="true">
                {folder.name ? folder.code : null}
              </span>}
            </Button>
        </li>;
      })}
      </ul>}
    </div>}
  </>;
  return <FileList moduleId={null} presentation={presentation} viewChoice overview={renderFolders} />;
}

export function moduleLabel({ code, name }: { code: string | null; name: string | null }): string {
  return code && name ? `${code} ${name}` : code ?? name ?? '';
}
