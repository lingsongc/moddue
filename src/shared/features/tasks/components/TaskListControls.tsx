// Page-wide module filter chips, exclusive sorting chips and a toggling sort-direction button.
import { ArrowUp, ArrowDown } from '@keyline-icons/react';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { Button } from '../../../components/Button/Button';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleLabel, type TaskSort } from '../taskList';
import styles from './TaskList.module.css';

type TaskListControlsProps = {
  modules: ModuleRecord[];
  moduleIds: string[];
  onModulesChange(value: string[]): void;
  sort: TaskSort;
  onSortChange(value: TaskSort): void;
  reversed: boolean;
  onDirectionChange(reversed: boolean): void;
};

export function TaskListControls({ modules, moduleIds, onModulesChange, sort, onSortChange, reversed, onDirectionChange }: TaskListControlsProps) {
  return <div className={styles.controls}>
    <section className={styles.controlGroup} aria-label="Module filtering">
      <p className={styles.controlLabel}>Modules <span>· All when none selected</span></p>
      <FilterChips label="Module filters" selectionMode="multiple" options={[
        ...[...modules].sort((a, b) => moduleLabel(a).localeCompare(moduleLabel(b))).map(module => ({ id: module.id, label: moduleLabel(module) })),
        { id: 'general', label: 'General' }]} selectedKeys={moduleIds} onSelectionChange={keys => onModulesChange([...keys].map(String))} />
    </section>
    <section className={styles.controlGroup} aria-label="Task sorting">
      <p className={styles.controlLabel}>Sort by</p>
      <div className={styles.sortControls}>
        <FilterChips label="Sort by" selectionMode="single" disallowEmptySelection
          options={[{ id: 'name', label: 'Name' }, { id: 'module', label: 'Module' }, { id: 'date', label: 'Deadline' }]}
          selectedKeys={[sort]} onSelectionChange={keys => {
            const key = [...keys][0];
            if (key === 'name' || key === 'module' || key === 'date') onSortChange(key);
          }} />
        <Button iconOnly variant="tonal" height={32} iconSize={16} expandTouchTarget
          aria-label={reversed ? 'Sort ascending' : 'Sort descending'}
          icon={reversed ? <ArrowDown size={16} /> : <ArrowUp size={16} />} onPress={() => onDirectionChange(!reversed)} />
      </div>
    </section>
  </div>;
}
