// Notes page content: General, then the open Handbook's modules, each a folder row with its file count that opens the
// folder. Without a Handbook only General is listed.
import { Folder } from '@keyline-icons/react';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { ListRow } from '../../../components/ListRow/ListRow';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { useAllFiles } from '../useFiles';
import styles from './NotesView.module.css';

/** Opens a folder: a module's ID, or null for General. */
type NotesViewProps = { onOpenFolder(moduleId: string | null): void };

export function NotesView({ onOpenFolder }: NotesViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const { query } = useAllFiles();

  if (timetable.status === 'loading') return <p role="status">Loading notes…</p>;
  if (timetable.status === 'failed') return <InlineNotice tone="error">Couldn’t open your notes on this device. Reload to try again.</InlineNotice>;
  const files = query.status === 'loaded' ? query.value : null;
  const count = (moduleId: string | null) => {
    if (!files) return undefined;
    const total = files.filter(file => file.attachment.moduleId === moduleId).length;
    return total === 1 ? '1 file' : `${total} files`;
  };
  const modules = timetable.saved?.modules ?? [];
  return <ul className={styles.folders} aria-label={academicText('Folders')}>
    <li><ListRow icon={<Folder />} label="General" value={count(null)} opens onPress={() => onOpenFolder(null)} /></li>
    {modules.map(({ record }) => <li key={record.id}>
      <ListRow icon={<Folder />} label={moduleLabel(record)} value={count(record.id)} opens onPress={() => onOpenFolder(record.id)} />
    </li>)}
  </ul>;
}

export function moduleLabel({ code, name }: { code: string | null; name: string | null }): string {
  return code && name ? `${code} ${name}` : code ?? name ?? '';
}
