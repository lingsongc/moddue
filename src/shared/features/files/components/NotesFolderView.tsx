// One Notes folder: a module's or General's files under the folder's name. A module that was deleted, or isn't in the
// open Handbook, says so with a way back to Notes.
import { useEffect, useRef } from 'react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useSavedTimetable } from '../../academic/useSavedTimetable';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { FileList } from './FileList';
import styles from './NotesView.module.css';

/** moduleId is undefined for General. */
type NotesFolderViewProps = { className?: string; moduleId: string | undefined; presentation: Presentation; onOpenNotes(): void };

export function NotesFolderView({ moduleId, presentation, onOpenNotes, className }: NotesFolderViewProps) {
  const academicText = useAcademicTerminology();
  const timetable = useSavedTimetable();
  const heading = useRef<HTMLHeadingElement>(null);
  const module = moduleId === undefined ? null
    : timetable.status === 'loaded' ? timetable.saved?.modules.find(item => item.record.id === moduleId) : undefined;
  const title = moduleId === undefined ? 'General' : module ? module.record.code ?? module.record.name : null;

  // The heading names the folder, so focus moves to it once the folder is known, as it does to other pages' headings.
  useEffect(() => {
    if (title) heading.current?.focus();
  }, [title]);

  if (moduleId !== undefined && timetable.status === 'loading') return <p role="status">{academicText('Loading module…')}</p>;
  if (title === null) return <div className={styles.missing}>
    <InlineNotice tone="info">{academicText('This module was deleted.')}</InlineNotice>
    <div><Button onPress={onOpenNotes}>Show notes</Button></div>
  </div>;
  return <div className={[styles.page, className].filter(Boolean).join(' ')}>
    <h1 ref={heading} tabIndex={-1}>{title}</h1>
    <div><FileList moduleId={moduleId ?? null} presentation={presentation} viewChoice /></div>
  </div>;
}
