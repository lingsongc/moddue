// General and the open Handbook's module folders as coloured folder artwork or compact rows.
import { Button } from 'react-aria-components';
import type { CSSProperties } from 'react';
import { Folder } from '@keyline-icons/react/fill';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ListRow } from '../../../components/ListRow/ListRow';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { useAllFiles } from '../useFiles';
import { moduleColourValue } from '../../timetable/timetableDraft';
import { setNotesFolderView, useNotesFolderView } from '../../../shell/devicePreferences';
import { NotesViewTabs } from './NotesViewTabs';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './NotesView.module.css';

/** Opens a folder: a module's ID, or null for General. */
type NotesViewProps = { onOpenFolder(moduleId: string | null): void };

export function NotesView({ onOpenFolder }: NotesViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const { query } = useAllFiles();
  const mode = useNotesFolderView();

  if (timetable.status === 'loading') return <p role="status">Loading notes…</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">Couldn’t open your notes on this device. Reload to try again.</InlineNotice>;
  const files = query.status === 'loaded' ? query.value : null;
  const count = (moduleId: string | null) => {
    if (!files) return undefined;
    const total = files.filter(file => file.attachment.moduleId === moduleId).length;
    return total === 1 ? '1 file' : `${total} files`;
  };
  const modules = timetable.saved?.modules ?? [];
  const folders = [
    { id: null, code: null, name: 'General', colour: 'slate', label: 'General' },
    ...modules.map(({ record }) => ({ ...record, label: moduleLabel(record) })),
  ];
  return <NotesViewTabs label="Folder view" mode={mode} onModeChange={setNotesFolderView}>
    <ul className={styles.folders} data-view={mode} aria-label={academicText('Folders')}>
      {folders.map(folder => {
        const fileCount = count(folder.id);
        const colour = { '--folder-colour': moduleColourValue(folder.colour) } as CSSProperties;
        return <li key={folder.id ?? 'general'} style={colour}>
          {mode === 'list'
            ? <ListRow icon={<Folder color="var(--folder-colour)" />} label={folder.label} value={fileCount} opens onPress={() => onOpenFolder(folder.id)} />
            : <Button className={`${styles.folderButton} ${rowStyles.surface}`} onPress={() => onOpenFolder(folder.id)}
              aria-label={[folder.label, fileCount].filter(Boolean).join(', ')}>
              <span className={styles.artwork} aria-hidden="true">
                <Folder className={styles.folderIcon} />
                {folder.id !== null && <span className={styles.folderTitle}>{folder.name ?? folder.code}</span>}
                <span className={styles.fileCount}>{fileCount}</span>
              </span>
              {(folder.code || folder.id === null) && <span className={styles.folderCode} aria-hidden="true">
                {folder.id === null ? 'General' : folder.name ? folder.code : null}
              </span>}
            </Button>}
        </li>;
      })}
    </ul>
  </NotesViewTabs>;
}

export function moduleLabel({ code, name }: { code: string | null; name: string | null }): string {
  return code && name ? `${code} ${name}` : code ?? name ?? '';
}
