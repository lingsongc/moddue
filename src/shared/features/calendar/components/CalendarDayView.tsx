// Selected-day task cards and details in a modal or inline surface.
import { useEffect, useRef, type ReactNode } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight, Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskCard } from '../../tasks/components/TaskCard/TaskCard';
import { TaskDetails } from '../../tasks/components/TaskDetails';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { EditableTask, ListedTask } from '../../tasks/data-access/taskRepository';
import { taskCategories } from '../../tasks/domain/task';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleLabel } from '../../tasks/taskList';
import styles from './CalendarDayView.module.css';

type CalendarDayViewProps = {
  date: CalendarDate;
  tasks: ListedTask[];
  modules: ModuleRecord[];
  presentation: Presentation;
  busy: boolean;
  status: 'loading' | 'failed' | 'loaded';
  notice?: ReactNode;
  inline?: boolean;
  detailsId?: string | null;
  failure?: { retry(): void } | null;
  onBack?(): void;
  onDetailAction?(task: EditableTask, action: TaskAction): void;
  onDateChange(date: CalendarDate): void;
  onOpenTask(id: string): void;
  onAction(id: string, action: TaskAction): void;
  onAddTask(): void;
  onClose(): void;
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function CalendarDayView({ date, tasks, modules, presentation, busy, status, notice,
  inline = false, detailsId = null, failure = null, onBack, onDetailAction,
  onDateChange, onOpenTask, onAction, onAddTask, onClose }: CalendarDayViewProps) {
  const label = dateFormat.format(date.toDate('UTC'));
  const body = useRef<HTMLDivElement>(null);
  const previousDetails = useRef(detailsId);
  const wasBusy = useRef(false);
  useEffect(() => {
    const returning = previousDetails.current !== null && !detailsId;
    previousDetails.current = detailsId;
    if (inline && !detailsId && !returning) return;
    const frame = requestAnimationFrame(() => body.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [detailsId, date, inline]);
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) body.current?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const dayFooter = <><Button variant="plain" icon={<Plus />} onPress={onAddTask}>Add task</Button><Button onPress={onClose}>Close</Button></>;
  const dayBody = <>
    {!inline && <div className={styles.navigation} aria-label="Day navigation">
      <Button variant="plain" iconOnly icon={<ChevronLeft />} aria-label="Previous day"
        isDisabled={date.year === 1 && date.month === 1 && date.day === 1} onPress={() => onDateChange(date.subtract({ days: 1 }))} />
      <Button variant="plain" iconOnly icon={<ChevronRight />} aria-label="Next day"
        isDisabled={date.year === 9999 && date.month === 12 && date.day === 31} onPress={() => onDateChange(date.add({ days: 1 }))} />
    </div>}
    <section className={styles.tasks} aria-label={`Tasks for ${label}`} tabIndex={0} aria-busy={busy}>
      {notice}
      {status === 'loading' ? <p role="status">Loading deadlines…</p> : status === 'failed' ? null : tasks.length ? <ul className={styles.list} aria-label="Day deadlines">
        {tasks.map(({ record }) => {
          const module = modules.find(item => item.id === record.moduleId);
          return <li key={record.id}><TaskCard title={record.title} moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null}
            typeLabel={taskCategories.find(item => item.id === record.category)?.label ?? record.category}
            status={record.status} deadline={record.deadline} timeOnly isDisabled={busy}
            onOpen={() => onOpenTask(record.id)} onAction={action => onAction(record.id, action)} /></li>;
        })}
      </ul> : <p>No deadlines for this day.</p>}
    </section>
  </>;
  return <TaskDetails taskId={detailsId} modules={modules} presentation={presentation} busy={busy} failure={failure}
    onClose={onClose} onBack={onBack} onAction={(task, action) => onDetailAction?.(task, action)}
    renderSurface={(detailBody, detailFooter) => inline ? <section className={styles.inline} aria-label="Selected day">
      <div className={styles.inlineHeader}>
        <h3 aria-live="polite">{detailsId ? 'Task details' : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date.toDate('UTC'))}</h3>
        {!detailsId && <Button variant="plain" icon={<Plus />} onPress={onAddTask}>Add task</Button>}
      </div>
      <div ref={body} tabIndex={-1} className={`${styles.body} ${styles.inlineBody}`}>{detailsId ? detailBody : dayBody}</div>
      {detailsId && <div className={styles.inlineFooter}>{detailFooter}</div>}
    </section> : <DialogOrSheet presentation={presentation} title={detailsId ? 'Task details' : label}
      size="large" showCloseButton={false} isOpen onOpenChange={open => { if (!open) onClose(); }}
      footer={detailsId ? detailFooter : dayFooter}>
      <div ref={body} tabIndex={-1} className={styles.body}>{detailsId ? detailBody : dayBody}</div>
    </DialogOrSheet>} />;
}
