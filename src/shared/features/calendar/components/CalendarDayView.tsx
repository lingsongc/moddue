// Selected-day task cards and details in a modal or inline surface.
import { useEffect, useRef, type ReactNode } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight, Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskCard } from '../../tasks/components/TaskCard/TaskCard';
import { TaskDetailsBody, TaskDetailsFooter } from '../../tasks/components/TaskDetails';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { EditableTask, ListedTask } from '../../tasks/data-access/taskRepository';
import { taskCategoryLabel } from '../../tasks/domain/task';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleLabel } from '../../tasks/taskList';
import styles from './CalendarDayView.module.css';

type CalendarDayViewProps = {
  date: CalendarDate;
  tasks: ListedTask[];
  modules: ModuleRecord[];
  now: Date;
  presentation: Presentation;
  busy: boolean;
  status: 'loading' | 'failed' | 'loaded';
  notice?: ReactNode;
  inline?: boolean;
  /** Set while the expanded month covers the inline day. */
  isInert?: boolean;
  /** What a vertical touch on the inline content does: change the calendar's view, or scroll the content first. */
  swipe?: 'page' | 'scroll';
  detailsId?: string | null;
  failure?: { retry(): void } | null;
  onBack(): void;
  onDetailAction(task: EditableTask, action: TaskAction): void;
  onDateChange(date: CalendarDate): void;
  onOpenTask(id: string): void;
  onAction(id: string, action: TaskAction): void;
  onAddTask(): void;
  onClose(): void;
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' });

export function CalendarDayView({ date, tasks, modules, now, presentation, busy, status, notice,
  inline = false, isInert = false, swipe, detailsId = null, failure = null, onBack, onDetailAction,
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
  // Touches can't scroll the list in this mode, so it must not stay scrolled past its first tasks.
  useEffect(() => { if (swipe === 'page' && body.current) body.current.scrollTop = 0; }, [swipe]);
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) body.current?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const footer = detailsId ? <TaskDetailsFooter taskId={detailsId} busy={busy} onClose={onClose} onAction={onDetailAction} />
    : <><Button variant="plain" icon={<Plus />} onPress={onAddTask}>Add task</Button><Button onPress={onClose}>Close</Button></>;
  const navigation = <div className={styles.navigation} aria-label="Day navigation">
      <Button variant="plain" iconOnly icon={<ChevronLeft />} aria-label="Previous day"
        isDisabled={date.year === 1 && date.month === 1 && date.day === 1} onPress={() => onDateChange(date.subtract({ days: 1 }))} />
      <Button variant="plain" iconOnly icon={<ChevronRight />} aria-label="Next day"
        isDisabled={date.year === 9999 && date.month === 12 && date.day === 31} onPress={() => onDateChange(date.add({ days: 1 }))} />
    </div>;
  const content = detailsId ? <TaskDetailsBody key={detailsId} taskId={detailsId} modules={modules} busy={busy} failure={failure} onBack={onBack} onAction={onDetailAction} /> : <>
    <section className={styles.tasks} aria-label={`Tasks for ${label}`} tabIndex={0} aria-busy={busy}>
      {notice}
      {status === 'loading' ? <p role="status">Loading deadlines…</p> : status === 'failed' ? null : tasks.length ? <ul className={styles.list} aria-label="Day deadlines">
        {tasks.map(({ record }) => {
          const module = modules.find(item => item.id === record.moduleId);
          return <li key={record.id}><TaskCard title={record.title} moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null}
            typeLabel={taskCategoryLabel(record.category)}
            status={record.status} deadline={record.deadline} deadlineFormat="time" now={now} isDisabled={busy}
            onOpen={() => onOpenTask(record.id)} onAction={action => onAction(record.id, action)} /></li>;
        })}
      </ul> : <p>No deadlines for this day.</p>}
    </section>
  </>;
  if (inline) return <section className={styles.inline} aria-label="Selected day" inert={isInert}>
    <div className={styles.inlineHeader}>
      <h3 aria-live="polite" aria-label={detailsId ? undefined : label}>{detailsId ? 'Task details' : <>
        <span className={styles.dayNumber}>{String(date.day).padStart(2, '0')}</span>
        <span className={styles.weekday}>{weekdayFormat.format(date.toDate('UTC'))}</span>
      </>}</h3>
      {!detailsId && <Button variant="plain" icon={<Plus />} onPress={onAddTask}>Add task</Button>}
    </div>
    <div ref={body} tabIndex={-1} className={`${styles.body} ${styles.inlineBody}`} data-swipe={swipe}
      onScroll={event => event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollTop > 0)}>{content}</div>
    {detailsId && <div className={styles.inlineFooter}>{footer}</div>}
  </section>;
  return <DialogOrSheet presentation={presentation} title={detailsId ? 'Task details' : shortDateFormat.format(date.toDate('UTC'))}
    headerActions={detailsId ? undefined : navigation}
    size="large" showCloseButton={false} isOpen onOpenChange={open => { if (!open) onClose(); }} footer={footer}>
    <div ref={body} tabIndex={-1} className={styles.body}>{content}</div>
  </DialogOrSheet>;
}
