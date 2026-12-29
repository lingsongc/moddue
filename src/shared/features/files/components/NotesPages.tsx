// The Notes overview and its folders. They load together, so opening a folder never shows a loading page in between.
import { go, notesFolderPath } from '../../../shell/navigation';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NotesFolderView } from './NotesFolderView';
import { NotesView } from './NotesView';

type NotesPagesProps = {
  /** The folder shown, or null for the overview. moduleId is undefined for General. */
  folder: { moduleId?: string; folderId?: string } | null;
  folderClassName?: string;
  presentation: Presentation;
  onOpenNotes(): void;
};

export function NotesPages({ folder, folderClassName, presentation, onOpenNotes }: NotesPagesProps) {
  if (!folder) return <NotesView presentation={presentation} onOpenFolder={moduleId => go(notesFolderPath(moduleId))} />;
  return <NotesFolderView key={folder.folderId ?? folder.moduleId ?? 'general'} className={folderClassName} moduleId={folder.moduleId} folderId={folder.folderId}
    presentation={presentation} onOpenNotes={onOpenNotes} />;
}
