// One Notes folder: a module's, General's, or a folder inside one, with links to the folders above it. A folder that was
// deleted can be restored here; a module that was deleted, or isn't in the open Handbook, says so with a way back to Notes.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { FolderPath } from '../../notes/components/FolderPath';
import { folderRepository } from '../../notes/data-access/noteStore';
import type { NamedPlace } from '../../notes/itemCommands';
import { moduleName, useNotesLibrary } from '../../notes/useNotes';
import { FileList } from './FileList';
import styles from './NotesView.module.css';

/** With folderId, the folder is found by it alone; otherwise moduleId is undefined for General. */
type NotesFolderViewProps = { className?: string; moduleId: string | undefined; folderId?: string; presentation: Presentation; onOpenNotes(): void };

export function NotesFolderView({ folderId, ...props }: NotesFolderViewProps) {
  return folderId === undefined ? <ModuleFolder {...props} /> : <InnerFolder {...props} folderId={folderId} />;
}

function ModuleFolder({ moduleId, presentation, onOpenNotes, className }: Omit<NotesFolderViewProps, 'folderId'>) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  if (moduleId === undefined) return <FolderPage title="General" above={[]} moduleId={null} folderId={null} presentation={presentation} className={className} />;
  if (timetable.status === 'loading') return <p role="status">{academicText('Loading module…')}</p>;
  const module = timetable.status === 'loaded' ? timetable.saved?.modules.find(item => item.record.id === moduleId) : undefined;
  if (!module) return <Missing onOpenNotes={onOpenNotes}>{academicText('This module was deleted.')}</Missing>;
  return <FolderPage title={module.record.code ?? module.record.name ?? ''} subtitle={module.record.code ? module.record.name : null} above={[]} moduleId={moduleId} folderId={null} presentation={presentation} className={className} />;
}

function InnerFolder({ folderId, presentation, onOpenNotes, className }: Omit<NotesFolderViewProps, 'folderId' | 'moduleId'> & { folderId: string }) {
  const { query, retry } = useNotesLibrary();
  const academicText = useAcademicTerminology();
  const [failed, setFailed] = useState(false);
  if (query.status === 'loading') return <p role="status">Loading folder…</p>;
  if (query.status === 'failed') return <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Try again</Button>}>Couldn’t load this folder.</InlineNotice>;
  const { placement, modules } = query.value;
  const folder = placement.folder(folderId);
  if (!folder) return <Missing onOpenNotes={onOpenNotes}>This folder isn’t on this device.</Missing>;
  if (placement.isModuleDeleted(folder.moduleId)) return <Missing onOpenNotes={onOpenNotes}>{academicText('The module this folder is in was deleted.')}</Missing>;
  const place = { moduleId: folder.moduleId, folderId };
  if (placement.isDeleted(place)) return <div className={styles.missing}>
    <InlineNotice tone="info" action={<Button variant="text" expandTouchTarget onPress={() => {
      setFailed(false);
      folderRepository.restore(folderId).catch(() => setFailed(true));
    }}>Restore</Button>}>This folder was deleted.</InlineNotice>
    {failed && <InlineNotice tone="error" announcement="assertive">Couldn’t restore this folder. Try again.</InlineNotice>}
    <div><Button onPress={onOpenNotes}>Show notes</Button></div>
  </div>;
  const above: NamedPlace[] = [{ place: { moduleId: folder.moduleId }, name: moduleName(modules, folder.moduleId) },
    ...placement.path(place).slice(0, -1).map(({ id, name }) => ({ place: { moduleId: folder.moduleId, folderId: id }, name }))];
  return <FolderPage title={folder.name} above={above} {...place} presentation={presentation} className={className} />;
}

type FolderPageProps = { title: string; /** A module's name beside its code. */ subtitle?: string | null; above: NamedPlace[]; moduleId: string | null; folderId: string | null; presentation: Presentation; className?: string };

function FolderPage({ title, subtitle, above, moduleId, folderId, presentation, className }: FolderPageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { query } = useNotesLibrary();
  // The heading names the folder, so focus moves to it when the page opens, as it does to other pages' headings.
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className={[styles.page, className].filter(Boolean).join(' ')}>
    <header className={styles.folderHeader}>
      <FolderPath places={above} placement={query.status === 'loaded' ? query.value.placement : null} />
      <h1 ref={heading} tabIndex={-1} title={title}>{title}</h1>
      {subtitle && <p className={styles.subtitle} title={subtitle}>{subtitle}</p>}
    </header>
    <div><FileList moduleId={moduleId} folderId={folderId} presentation={presentation} viewChoice /></div>
  </div>;
}

function Missing({ children, onOpenNotes }: { children: string; onOpenNotes(): void }) {
  return <div className={styles.missing}>
    <InlineNotice tone="info">{children}</InlineNotice>
    <div><Button onPress={onOpenNotes}>Show notes</Button></div>
  </div>;
}
