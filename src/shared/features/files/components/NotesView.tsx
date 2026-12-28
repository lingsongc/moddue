// One Notes browser with a shared toolbar and display choice for module folders and what is in General. Items and files can
// be dropped on a module folder.
import type { CSSProperties } from 'react';
import { GridList, GridListItem, Text, VisuallyHidden } from 'react-aria-components';
import { Folder } from '@keyline-icons/react/fill';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { countWithin, itemsLabel } from '../../notes/folderContents';
import { foldText, hasWords, markName } from '../../notes/noteSearch';
import { useItemDragging } from '../../notes/useItemDragging';
import { moduleColourValue } from '../../timetable/timetableDraft';
import { moduleLabel } from '../../notes/useNotes';
import type { NotesDisplayMode } from '../../../shell/devicePreferences';
import { FileItem } from './FileItem';
import { FileGrid } from './FileRow';
import { FileList, type OverviewContext } from './FileList';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import rowStyles from '../../../components/ListRow/RowInteraction.module.css';
import styles from './NotesView.module.css';

/** Opens a folder: a module's ID, or null for General. */
type NotesViewProps = { onOpenFolder(moduleId: string | null): void; presentation: Presentation };

export function NotesView({ onOpenFolder, presentation }: NotesViewProps) {
  return <FileList moduleId={null} presentation={presentation} viewChoice
    overview={(mode, context) => <ModuleFolders mode={mode} {...context} onOpenFolder={onOpenFolder} />} />;
}

function ModuleFolders({ mode, library, words, onAddFiles, onLeave, onOpenFolder }: OverviewContext & { mode: NotesDisplayMode; onOpenFolder(moduleId: string): void }) {
  const academicText = useAcademicTerminology();
  const open = (moduleId: string) => {
    onLeave();
    onOpenFolder(moduleId);
  };
  const timetable = useSavedTimetable();
  const modules = timetable.status === 'loaded' ? timetable.saved?.modules ?? [] : [];
  const folders = modules.filter(({ record }) => hasWords(foldText(moduleLabel(record)), words)).map(({ record }) => ({ ...record, label: moduleLabel(record),
    count: library ? itemsLabel(countWithin({ moduleId: record.id }, library)) : '' }));
  const dragAndDropHooks = useItemDragging({ placement: library?.placement ?? null, itemOf: null, here: null, onAddFiles,
    placeOf: key => { const folder = folders.find(item => item.id === key); return folder ? { place: { moduleId: folder.id }, name: folder.code ?? folder.label } : null; } });

  return <>
    {timetable.status === 'loading' && <p role="status">Loading notes…</p>}
    {timetable.status === 'failed' && <InlineNotice tone="error">Couldn’t open your module folders on this device. Reload to try again.</InlineNotice>}
    {folders.length > 0 && <div className={styles.foldersSection} data-module-folders>
      {mode === 'list' ? <FileGrid label={academicText('Folders')} dragAndDropHooks={dragAndDropHooks}>
        {folders.map(folder => <FileItem key={folder.id} id={folder.id} name={folder.label}
          found={words.length > 0 ? { name: markName(folder.label, words), location: null, excerpt: null } : undefined}
          icon={<Folder size={20} color={moduleColourValue(folder.colour)} />} description={folder.count}
          meta={<span>{folder.count}</span>} onOpen={() => open(folder.id)} />)}
      </FileGrid> : <GridList className={styles.folders} data-view={mode} layout="grid" aria-label={academicText('Folders')} dragAndDropHooks={dragAndDropHooks}>
        {folders.map(folder => <GridListItem key={folder.id} id={folder.id} textValue={folder.label} onAction={() => open(folder.id)}
          className={`${styles.folderButton} ${rowStyles.surface} ${rowStyles.tile}`} style={{ '--folder-colour': moduleColourValue(folder.colour) } as CSSProperties}>
          <VisuallyHidden><Text slot="description">{folder.count}</Text></VisuallyHidden>
          <span className={styles.artwork} aria-hidden="true">
            <Folder className={styles.folderIcon} />
            <span className={styles.folderTitle}>{folder.name ?? folder.code}</span>
            <span className={styles.fileCount}>{folder.count}</span>
          </span>
          {folder.code && <span className={styles.folderCode} aria-hidden="true">{folder.name ? folder.code : null}</span>}
        </GridListItem>)}
      </GridList>}
    </div>}
  </>;
}
