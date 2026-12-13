// Page-wide task-type and module filter chips, exclusive sorting chips and a toggling sort-direction button.
import { ArrowUp, ArrowDown } from '@keyline-icons/react';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { Button } from '../../../components/Button/Button';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { taskCategoriesFor } from '../domain/task';
import type { EducationLevel } from '../../handbooks/educationLevels';
import { moduleLabel, type TaskSort } from '../taskList';
import styles from './TaskList.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type TaskListControlsProps = {
  educationLevel: EducationLevel | null;
  modules: ModuleRecord[];
  moduleIds: string[];
  categoryIds: string[];
  onCategoriesChange(value: string[]): void;
  onModulesChange(value: string[]): void;
  sort: TaskSort;
  onSortChange(value: TaskSort): void;
  reversed: boolean;
  onDirectionChange(reversed: boolean): void;
};

export function TaskListControls({ educationLevel, modules, moduleIds, onModulesChange, categoryIds, onCategoriesChange, sort, onSortChange, reversed, onDirectionChange }: TaskListControlsProps) {
  const academicText = useAcademicTerminology();
  return <div className={styles.controls}>
    <section className={styles.controlGroup} aria-label="Task sorting">
      <p className={styles.controlLabel}>Sort by</p>
      <div className={styles.sortControls}>
        <FilterChips label="Sort by" selectionMode="single" disallowEmptySelection
          options={[{ id: 'name', label: 'Name' }, { id: 'module', label: academicText('Module') }, { id: 'date', label: 'Date' }]}
          selectedKeys={[sort]} onSelectionChange={keys => {
            const key = [...keys][0];
            if (key === 'name' || key === 'module' || key === 'date') onSortChange(key);
          }} />
        <Button iconOnly variant="tonal" height={32} iconSize={16} expandTouchTarget
          aria-label={reversed ? 'Sort ascending' : 'Sort descending'}
          icon={reversed ? <ArrowDown size={16} /> : <ArrowUp size={16} />} onPress={() => onDirectionChange(!reversed)} />
      </div>
    </section>
    <section className={`${styles.controlGroup} ${styles.filters}`} aria-label="Filtering">
      <p className={styles.controlLabel}>Filter</p>
      <div className={styles.filterControls}>
        <FilterChips label="Task type filters" selectionMode="multiple" scrollable options={[...taskCategoriesFor(educationLevel), { id: 'event', label: 'Event' }]}
          selectedKeys={categoryIds} onSelectionChange={keys => onCategoriesChange([...keys].map(String))} />
        <FilterChips label={academicText('Module filters')} selectionMode="multiple" scrollable options={[
          ...[...modules].sort((a, b) => moduleLabel(a).localeCompare(moduleLabel(b))).map(module => ({ id: module.id, label: moduleLabel(module) })),
          { id: 'general', label: 'General' }]} selectedKeys={moduleIds} onSelectionChange={keys => onModulesChange([...keys].map(String))} />
      </div>
    </section>
  </div>;
}
