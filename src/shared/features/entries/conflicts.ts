// Fields that devices changed differently: how they are announced, and the values to choose from when reviewing them.
import { canonicalJson } from '../../sync/encoding';
import type { ModuleRecord } from '../academic/domain/academicRecords';
import type { EventWhen } from '../events/domain/event';
import { eventRangeText } from '../events/eventDisplay';
import { taskCategoryLabel, taskStatusLabels, type Deadline, type TaskStatus } from '../tasks/domain/task';
import type { EditableEntry } from './taskActions';
import { deadlineText, moduleDetailLabel } from '../tasks/taskDetails';

/** One version of the conflicting fields, shown as a column. */
export type ConflictVersion = {
  name: string;
  /** When its device last changed it; absent for the mix of versions shown now. */
  changedAt?: Date;
  isCurrent: boolean;
  isDisabled: boolean;
  fields: Record<string, unknown>;
  values: { label: string; text: string }[];
};
type ChoiceContext = { modules: ModuleRecord[]; now: Date; timeZone: string; moduleTerm: string };

export const conflictNote = ', has conflicting changes';

/** An entry's action menu name and items, marked and led by Review when the entry has conflicts. */
export function entryMenu<T extends { id: string; label: string }>(title: string, items: T[], hasConflicts = false) {
  return {
    triggerLabel: `Actions for ${title}${hasConflicts ? conflictNote : ''}`,
    items: hasConflicts ? [{ id: 'review', label: 'Review', isAttention: true }, ...items] : items,
    isMarked: hasConflicts,
  };
}

/**
 * Each device's version of the conflicting fields, in the order details show them, led by the one shown now. The shown
 * values can come from different devices; that mix is then a version of its own.
 */
export function conflictVersions({ item }: EditableEntry, context: ChoiceContext): ConflictVersion[] {
  const { versions = [] } = item, record: Record<string, unknown> = item.record;
  const names = { title: 'Title', moduleId: context.moduleTerm, category: 'Type', start: 'Start', deadline: 'Deadline', when: 'When', status: 'Status', description: 'Description' };
  const fields = Object.entries(names).filter(([field]) => item.conflicts?.[field]);
  const shown = Object.fromEntries(fields.map(([field]) => [field, record[field]]));
  const isShown = (version: Record<string, unknown>) => canonicalJson(version) === canonicalJson(shown);
  const columns = [
    ...(versions.some(version => isShown(version.fields)) ? [] : [{ name: 'Mixed', fields: shown }]),
    ...versions.map(({ fields: chosen, changedAt, isThisDevice }) => ({
      name: isThisDevice ? 'This device' : 'Another device', changedAt: new Date(changedAt * 1000), fields: chosen })),
  ];
  return columns.map(column => ({
    ...column,
    isCurrent: isShown(column.fields),
    isDisabled: typeof column.fields.moduleId === 'string' && !context.modules.some(module => module.id === column.fields.moduleId),
    values: fields.map(([field, label]) => {
      const value = column.fields[field], text = valueLabel(field, value, context);
      // The same moment entered in two timezones reads the same here, so the timezone tells them apart.
      const isAmbiguous = columns.some(({ fields: other }) => canonicalJson(other[field]) !== canonicalJson(value) && valueLabel(field, other[field], context) === text);
      return { label, text: isAmbiguous ? `${text}${enteredTimezone(field, value)}` : text };
    }),
  })).sort((left, right) => Number(right.isCurrent) - Number(left.isCurrent));
}

function valueLabel(field: string, value: unknown, { modules, now, timeZone, moduleTerm }: ChoiceContext): string {
  switch (field) {
    case 'moduleId': return moduleDetailLabel(value as string | null, modules.find(module => module.id === value), moduleTerm);
    case 'category': return taskCategoryLabel(value as string);
    case 'start':
    case 'deadline': return deadlineText(value as Deadline | null, timeZone);
    case 'when': return eventRangeText(value as EventWhen, { now, timeZone });
    case 'status': return taskStatusLabels[value as TaskStatus];
    case 'description': return value as string | null || 'No description';
    default: return String(value);
  }
}

function enteredTimezone(field: string, value: unknown): string {
  if ((field === 'deadline' || field === 'start') && value) return ` (${(value as Deadline).originalTimezone})`;
  const when = field === 'when' ? value as EventWhen : null;
  return when && !when.allDay ? ` (${[...new Set([when.start.originalTimezone, when.end.originalTimezone])].join(', ')})` : '';
}
