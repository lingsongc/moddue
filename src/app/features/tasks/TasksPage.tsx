// App Tasks page: touch-friendly list controls, with the long edit form replacing the list.
import { useState } from 'react';
import { useTaskControls } from '../../../shared/features/tasks/useTaskControls';
import { TaskListControls } from '../../../shared/features/tasks/components/TaskListControls';
import { TaskListResults } from '../../../shared/features/tasks/components/TaskListResults';

export function TasksPage() {
  const controls = useTaskControls();
  const [editing, setEditing] = useState(false);
  return <>
    {!editing && <TaskListControls modules={controls.data.modules} moduleIds={controls.moduleIds} onModulesChange={controls.setModuleIds}
      sort={controls.sort} onSortChange={controls.setSort} reversed={controls.reversed} onDirectionChange={controls.setReversed} />}
    <TaskListResults controls={controls} presentation="sheet" onEditingChange={setEditing} />
  </>;
}
