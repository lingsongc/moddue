// Selected-day event and task cards, or one's details, in a modal or inline surface.
import { useEffect, useRef, type ReactNode } from 'react';
import type { CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight, Plus } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TaskCard } from '../../tasks/components/TaskCard/TaskCard';
import { EntryDetailsBody, EntryDetailsFooter } from '../../entries/components/EntryDetails';
import { EventCard } from '../../events/components/EventCard';
import type { ListedEvent } from '../../events/data-access/eventRepository';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { ListedTask } from '../../tasks/data-access/taskRepository';
import { taskCategoryLabel } from '../../tasks/domain/task';
import type { EditableEntry, EntryRef } from '../../entries/taskActions';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { moduleLabel } from '../../entries/taskList';
import { formatShortMonth } from '../../../time/shortMonths';
import styles from './CalendarDayView.module.css';

type CalendarDayViewProps = {
  date: CalendarDate;
  tasks: ListedTask[];
  events: ListedEvent[];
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
  details?: EntryRef | null;
  failure?: { retry(): void } | null;
  onBack(): void;
  onDetailAction(entry: EditableEntry, action: TaskAction): void;
  onDateChange(date: CalendarDate): void;
  onOpenEntry(entry: EntryRef): void;
  onAction(entry: EntryRef, action: TaskAction): void;
  onAdd(): void;
  onClose(): void;
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' });

export function CalendarDayView({ date, tasks, events, modules, now, presentation, busy, status, notice,
  inline = false, isInert = false, swipe, details = null, failure = null, onBack, onDetailAction,
  onDateChange, onOpenEntry, onAction, onAdd, onClose }: CalendarDayViewProps) {
  const label = dateFormat.format(date.toDate('UTC'));
  const body = useRef<HTMLDivElement>(null);
  const previousDetails = useRef(details);
  const wasBusy = useRef(false);
  useEffect(() => {
    const returning = previousDetails.current !== null && !details;
    previousDetails.current = details;
    if (inline && !details && !returning) return;
    const frame = requestAnimationFrame(() => body.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [details, date, inline]);
  // Touches can't scroll the list in this mode, so it must not stay scrolled past its first tasks.
  useEffect(() => { if (swipe === 'page' && body.current) body.current.scrollTop = 0; }, [swipe]);
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) body.current?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const addButton = <Button variant="plain" icon={<Plus />} aria-label="Add task or event" onPress={onAdd}>Add</Button>;
  const detailsTitle = details && (details.kind === 'task' ? 'Task details' : 'Event details');
  const footer = details ? <EntryDetailsFooter entry={details} busy={busy} onClose={onClose} onAction={onDetailAction} />
    : <>{addButton}<Button onPress={onClose}>Close</Button></>;
  const navigation = <div className={styles.navigation} aria-label="Day navigation">
      <Button variant="plain" iconOnly icon={<ChevronLeft />} aria-label="Previous day"
        isDisabled={date.year === 1 && date.month === 1 && date.day === 1} onPress={() => onDateChange(date.subtract({ days: 1 }))} />
      <Button variant="plain" iconOnly icon={<ChevronRight />} aria-label="Next day"
        isDisabled={date.year === 9999 && date.month === 12 && date.day === 31} onPress={() => onDateChange(date.add({ days: 1 }))} />
    </div>;
  const content = details ? <EntryDetailsBody key={details.id} entry={details} modules={modules} presentation={presentation} busy={busy} failure={failure} onBack={onBack} onAction={onDetailAction} /> : <>
    <section className={styles.tasks} aria-label={`Tasks and events for ${label}`} tabIndex={0} aria-busy={busy}>
      {notice}
      {status === 'loading' ? <p role="status">Loading your day…</p> : status === 'failed' ? null : tasks.length || events.length ? <ul className={styles.list} aria-label="Events and tasks">
        {events.map(({ record, conflicts }) => {
          const module = modules.find(item => item.id === record.moduleId), entry: EntryRef = { kind: 'event', id: record.id };
          return <li key={`event:${record.id}`}><EventCard event={record} hasConflicts={Boolean(conflicts)} format="day" moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null} now={now}
            isDisabled={busy} onOpen={() => onOpenEntry(entry)} onAction={action => onAction(entry, action)} /></li>;
        })}
        {tasks.map(({ record, conflicts }) => {
          const module = modules.find(item => item.id === record.moduleId), entry: EntryRef = { kind: 'task', id: record.id };
          return <li key={`task:${record.id}`}><TaskCard title={record.title} moduleLabel={moduleLabel(module)} moduleColour={module?.colour ?? null}
            typeLabel={taskCategoryLabel(record.category)}
            hasConflicts={Boolean(conflicts)} status={record.status} deadline={record.deadline} start={record.start} deadlineFormat="time" now={now} isDisabled={busy}
            onOpen={() => onOpenEntry(entry)} onAction={action => onAction(entry, action)} /></li>;
        })}
      </ul> : <p>Nothing on this day.</p>}
    </section>
  </>;
  if (inline) return <section className={styles.inline} aria-label="Selected day" inert={isInert}>
    <div className={styles.inlineHeader}>
      <h3 aria-live="polite" aria-label={details ? undefined : label}>{detailsTitle ?? <>
        <span className={styles.dayNumber}>{String(date.day).padStart(2, '0')}</span>
        <span className={styles.weekday}>{weekdayFormat.format(date.toDate('UTC'))}</span>
      </>}</h3>
      {!details && addButton}
    </div>
    <div ref={body} tabIndex={-1} className={`${styles.body} ${styles.inlineBody}`} data-swipe={swipe}
      onScroll={event => event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollTop > 0)}>{content}</div>
    {details && <div className={styles.inlineFooter}>{footer}</div>}
  </section>;
  return <DialogOrSheet presentation={presentation} title={detailsTitle ?? formatShortMonth(shortDateFormat, date.toDate('UTC'))}
    headerActions={details ? undefined : navigation}
    size="large" isOpen onOpenChange={open => { if (!open) onClose(); }} footer={footer}>
    <div ref={body} tabIndex={-1} className={styles.body}>{content}</div>
  </DialogOrSheet>;
}
