// App Tasks page: touch-friendly list controls, with the long edit form replacing the list.
import { useCallback, useState } from 'react';
import { useTaskControls } from '../../../shared/features/tasks/useTaskControls';
import { TaskListControls } from '../../../shared/features/tasks/components/TaskListControls';
import type { TaskEditorState } from '../../../shared/features/tasks/components/TaskEditor';
import { TaskListResults } from '../../../shared/features/tasks/components/TaskListResults';

export function TasksPage({ onEditingChange }: { onEditingChange(editor: TaskEditorState | null): void }) {
  const controls = useTaskControls();
  const [editing, setEditing] = useState(false);
  const editingChanged = useCallback((editor: TaskEditorState | null) => {
    setEditing(editor !== null);
    onEditingChange(editor);
  }, [onEditingChange]);
  return <>
    {!editing && <TaskListControls educationLevel={controls.educationLevel} modules={controls.data.modules} moduleIds={controls.moduleIds} onModulesChange={controls.setModuleIds}
      categoryIds={controls.categoryIds} onCategoriesChange={controls.setCategoryIds}
      sort={controls.sort} onSortChange={controls.setSort} reversed={controls.reversed} onDirectionChange={controls.setReversed} />}
    <TaskListResults controls={controls} presentation="sheet" onEditingChange={editingChanged} />
  </>;
}
