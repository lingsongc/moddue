// Web Tasks page: shared page-wide controls above status-tab results.
import { useTaskControls } from '../../../shared/features/entries/useTaskControls';
import { TaskListControls } from '../../../shared/features/entries/components/TaskListControls';
import { TaskListResults } from '../../../shared/features/entries/components/TaskListResults';

export function TasksPage() {
  const controls = useTaskControls();
  return <>
    <TaskListControls educationLevel={controls.educationLevel} modules={controls.data.modules} moduleIds={controls.moduleIds} onModulesChange={controls.setModuleIds}
      categoryIds={controls.categoryIds} onCategoriesChange={controls.setCategoryIds}
      sort={controls.sort} onSortChange={controls.setSort} reversed={controls.reversed} onDirectionChange={controls.setReversed} />
    <TaskListResults controls={controls} presentation="dialog" />
  </>;
}
