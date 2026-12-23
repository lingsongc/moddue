// The layout a module's page and General's page share: a coloured band, the page's own sections, its tasks and events with
// status tabs and Add, then its notes and files. In the app view, editing a task or event takes over the page.
import { useCallback, useState, type ReactNode } from 'react';
import { Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import type { TaskEditorState } from '../../entries/components/TaskEditor';
import { TaskListResults } from '../../entries/components/TaskListResults';
import { useTaskControls } from '../../entries/useTaskControls';
import { FileList } from '../../files/components/FileList';
import styles from './ModuleView.module.css';

export type ModulePageEntries = {
  className?: string;
  presentation: Presentation;
  onAdd(): void;
  onEditingChange?(editor: TaskEditorState | null): void;
};
type ModulePageProps = ModulePageEntries & {
  /** The module whose tasks and events are listed, or null for General. */
  moduleId: string | null;
  band: ReactNode;
  children?: ReactNode;
};

export function ModulePage({ moduleId, band, children, presentation, onAdd, onEditingChange, className }: ModulePageProps) {
  const controls = useTaskControls(moduleId);
  const [editing, setEditing] = useState(false);
  const editingChanged = useCallback((editor: TaskEditorState | null) => {
    setEditing(editor !== null);
    onEditingChange?.(editor);
  }, [onEditingChange]);
  const replaced = editing && presentation === 'sheet';
  return <div className={[replaced ? undefined : styles.page, className].filter(Boolean).join(' ')}>
    {!replaced && band}
    {!replaced && children}
    <section className={replaced ? undefined : styles.section} aria-label="Tasks">
      {!replaced && <div className={styles.entriesHeading}>
        <h2>Tasks</h2>
        <Button variant="tonal" icon={<Plus />} aria-label="Add task or event here" onPress={onAdd}>Add</Button>
      </div>}
      <TaskListResults controls={controls} presentation={presentation} onEditingChange={editingChanged} />
    </section>
    {!replaced && <div><FileList moduleId={moduleId} presentation={presentation} title="Notes and files" /></div>}
  </div>;
}
