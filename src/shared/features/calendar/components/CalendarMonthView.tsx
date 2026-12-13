// Saved deadlines with responsive month/week states, selected-day content and shared task actions.
import { useEffect, useRef, useState } from 'react';
import { fromDate, toCalendarDate, type CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useTaskList } from '../../tasks/useTaskList';
import { TaskFormDialog } from '../../tasks/components/TaskFormDialog';
import { TaskDetails } from '../../tasks/components/TaskDetails';
import { TaskForm } from '../../tasks/components/TaskForm';
import { TaskFormActions } from '../../tasks/components/TaskFormActions';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { TaskEditorState } from '../../tasks/components/TaskListResults';
import type { EditableTask } from '../../tasks/data-access/taskRepository';
import { taskRepository } from '../../tasks/data-access/taskStore';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import type { TaskRecord } from '../../tasks/domain/task';
import { calendarMonthDays } from '../calendarMonth';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarDayView } from './CalendarDayView';
import { CalendarViewSelect } from './CalendarViewSelect';
import { navigateCalendar, snapCalendarLayout, type CalendarLayout } from '../calendarLayout';
import styles from './CalendarMonth.module.css';
import formStyles from '../../tasks/components/TaskList.module.css';

const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });

type CalendarMonthViewProps = {
  narrow: boolean;
  swipeNavigation?: boolean;
  onTaskSaved(task: TaskRecord): void;
  presentation: Presentation;
  onEditingChange?(editor: TaskEditorState | null): void;
};

export function CalendarMonthView({ narrow, swipeNavigation = false, onTaskSaved, presentation, onEditingChange }: CalendarMonthViewProps) {
  const wide = !narrow;
  const [now, setNow] = useState(() => new Date());
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = toCalendarDate(fromDate(now, timeZone));
  const [month, setMonth] = useState(() => today.set({ day: 1 }));
  const [selected, setSelected] = useState(() => today);
  const [layout, setLayout] = useState<CalendarLayout>('compact');
  const inlineDay = !wide && layout !== 'expanded';
  const [capture, setCapture] = useState<{ id: string; date: CalendarDate } | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [day, setDay] = useState<CalendarDate | null>(null);
  const visibleDay = inlineDay ? selected : day;
  const [editing, setEditing] = useState<EditableTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ retry(): void } | null>(null);
  const [deleted, setDeleted] = useState<EditableTask | null>(null);
  const calendar = useRef<HTMLElement>(null);
  const triggerId = useRef<string | null>(null);
  const dayTrigger = useRef<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const restoreFocus = () => requestAnimationFrame(() => {
    const row = [...calendar.current?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []]
      .find(element => element.dataset.taskId === triggerId.current);
    const dateButton = [...calendar.current?.querySelectorAll<HTMLElement>('[data-day-trigger]') ?? []]
      .find(element => element.dataset.dayTrigger === dayTrigger.current);
    const target = dayTrigger.current ? dateButton : row?.querySelector<HTMLElement>('button');
    if (target?.getClientRects().length) target.focus();
    else calendar.current?.querySelector<HTMLElement>('[aria-label="Today"]')?.focus();
  });
  const finishEditing = () => setEditing(null);
  useEffect(() => {
    onEditingChange?.(editing ? { cancel: finishEditing } : null);
    return () => onEditingChange?.(null);
  }, [editing, onEditingChange]);
  const changeTask = async (task: EditableTask, edit: { kind: 'delete' | 'restore' } | { kind: 'patch'; fields: { status: string } }, requestId: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await taskRepository.change(task, edit, requestId);
      if (!mounted.current) return;
      if (edit.kind === 'delete') { setDeleted(task); setDetailsId(null); if (!visibleDay) restoreFocus(); }
      if (edit.kind === 'restore') { setDeleted(null); if (!visibleDay) restoreFocus(); }
    } catch {
      if (mounted.current) setFailure({ retry: () => { void changeTask(task, edit, requestId); } });
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const act = (task: EditableTask, action: TaskAction) => {
    if (pending.current) return;
    if (action === 'edit') { setFailure(null); setEditing(task); return; }
    void changeTask(task, action === 'delete' ? { kind: 'delete' } : { kind: 'patch', fields: { status: action.moveTo } }, crypto.randomUUID());
  };
  const actById = async (id: string, action: TaskAction) => {
    if (pending.current) return;
    setFailure(null);
    try {
      const task = await taskRepository.load(id);
      if (!mounted.current) return;
      if (!task || task.deleted) throw new Error('Task unavailable');
      if (action === 'edit') { triggerId.current = id; setDetailsId(id); }
      act(task, action);
    } catch {
      if (mounted.current) setFailure({ retry: () => { void actById(id, action); } });
    }
  };
  const { query, retry } = useTaskList();
  // A deletion or deadline edit can remove the card while details are closing.
  useEffect(() => {
    if (!detailsId && !editing && !visibleDay && (triggerId.current || dayTrigger.current) && document.activeElement === document.body) restoreFocus();
  }, [query, detailsId, editing, visibleDay]);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const monthLabel = monthFormat.format(month.toDate('UTC'));
  const headingMeasure = monthFormat.format(month.set({ month: 9 }).toDate('UTC'));
  const data = query.status === 'loaded' ? query.value : { tasks: [], modules: [] };
  const weeks = calendarMonthDays(month, data.tasks, timeZone);
  const visibleWeeks = !wide && layout === 'week'
    ? calendarMonthDays(selected, data.tasks, timeZone).filter(week => week.some(item => item.date.compare(selected) === 0)) : weeks;
  const dayTasks = visibleDay ? calendarMonthDays(visibleDay, data.tasks, timeZone).flat().find(item => item.date.compare(visibleDay) === 0)!.tasks : [];
  const closeDay = () => { setDay(null); setDetailsId(null); restoreFocus(); };
  const chooseDate = (date: CalendarDate) => {
    dayTrigger.current = date.toString();
    setSelected(date);
    setFailure(null);
    if (layout === 'expanded') setDay(date);
    else { setDetailsId(null); setMonth(date.set({ day: 1 })); }
  };
  const move = (direction: -1 | 1) => {
    const next = navigateCalendar(wide ? month : selected, wide ? 'expanded' : layout, direction);
    setMonth(next.set({ day: 1 }));
    setSelected(next);
    setDetailsId(null);
  };
  const changeLayout = (value: CalendarLayout) => {
    setLayout(value);
    setMonth(selected.set({ day: 1 }));
    setDay(null);
    setDetailsId(null);
  };
  const taskNotices = <>
    {failure && !detailsId && <div className={styles.notice}><InlineNotice tone="error" announcement="assertive"
      action={<Button variant="plain" isDisabled={busy} onPress={failure.retry}>Retry</Button>}>Couldn’t save or open this task. Your saved data is kept.</InlineNotice></div>}
    {deleted && <div className={styles.notice}><InlineNotice tone="info" announcement="polite"
      action={<Button variant="plain" isDisabled={busy} onPress={() => { void changeTask(deleted, { kind: 'restore' }, crypto.randomUUID()); }}>Restore</Button>}>Task moved to bin.</InlineNotice></div>}
  </>;

  if (presentation === 'sheet' && editing) return <section className={formStyles.editor} aria-label="Edit task">
    <TaskForm key={editing.record.id} editing={editing} onSavingChange={setBusy} onSaved={finishEditing}>
      <TaskFormActions label="Save task" saving={busy} />
    </TaskForm>
  </section>;

  return <section ref={calendar} className={styles.calendar} aria-label="Deadline calendar" data-mode={wide ? undefined : layout}
    data-calendar-inline={inlineDay || undefined}
    onPointerDownCapture={event => {
      suppressClick.current = false;
      swipeStart.current = narrow && swipeNavigation && event.button === 0 && event.isPrimary
        && (event.target as Element).closest('[data-calendar-swipe]') ? { x: event.clientX, y: event.clientY } : null;
    }}
    onPointerUpCapture={event => {
      const start = swipeStart.current;
      swipeStart.current = null;
      if (!start) return;
      const distance = start.y - event.clientY;
      const next = snapCalendarLayout(layout, distance);
      if (next === layout || Math.abs(distance) < Math.abs(start.x - event.clientX) * 1.2) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick.current = true;
      changeLayout(next);
    }}
    onPointerCancel={() => { swipeStart.current = null; }}
    onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
    <div className={styles.toolbar}>
      <div className={styles.monthControls}>
        <h2 className={styles.heading} aria-live="polite" aria-atomic="true">
          <span className={styles.headingMeasure} aria-hidden="true">{headingMeasure}</span><span>{monthLabel}</span>
        </h2>
        <div className={styles.arrows}>
          <Button variant="plain" iconOnly icon={<ChevronLeft />} aria-label={!wide && layout === 'week' ? 'Previous week' : 'Previous month'} expandTouchTarget
            isDisabled={month.year === 1 && month.month === 1} onPress={() => move(-1)} />
          <Button variant="plain" iconOnly icon={<ChevronRight />} aria-label={!wide && layout === 'week' ? 'Next week' : 'Next month'} expandTouchTarget
            isDisabled={month.year === 9999 && month.month === 12} onPress={() => move(1)} />
        </div>
      </div>
      {narrow && swipeNavigation && <div className={styles.assistiveView}>
        <CalendarViewSelect layout={layout} onChange={changeLayout} />
      </div>}
      <Button variant="outline" width={40} padding={0} aria-label="Today" expandTouchTarget
        onPress={() => { setMonth(today.set({ day: 1 })); setSelected(today); setDetailsId(null); }}>{today.day}</Button>
    </div>
    {query.status === 'loading' && <p role="status">Loading calendar deadlines…</p>}
    {query.status === 'failed' && <div className={styles.notice}><InlineNotice tone="error"
      action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load calendar deadlines on this device.</InlineNotice></div>}
    {!visibleDay && taskNotices}
    <CalendarMonthGrid weeks={visibleWeeks} modules={data.modules} monthLabel={monthLabel} today={today} now={now} timeZone={timeZone}
      layout={wide ? undefined : layout} selected={wide ? undefined : selected} swipeEnabled={narrow && swipeNavigation} monthWeekCount={weeks.length}
      onAddTask={date => setCapture({ id: crypto.randomUUID(), date })}
      onOpenTask={id => { dayTrigger.current = null; triggerId.current = id; setFailure(null); setDetailsId(id); }}
      onOpenDay={chooseDate} />
    {visibleDay && !editing && <CalendarDayView date={visibleDay} tasks={dayTasks} modules={data.modules} inline={inlineDay}
      presentation={presentation} busy={busy} status={query.status} onDateChange={date => { setDay(date); setSelected(date); }}
      onClose={inlineDay ? () => setDetailsId(null) : closeDay}
      detailsId={detailsId} failure={failure} onBack={() => setDetailsId(null)} onDetailAction={act}
      onOpenTask={id => { triggerId.current = id; setFailure(null); setDetailsId(id); }}
      onAction={(id, action) => { void actById(id, action); }} onAddTask={() => setCapture({ id: crypto.randomUUID(), date: visibleDay })}
      notice={<>{query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load calendar deadlines on this device.</InlineNotice>}{taskNotices}</>} />}
    {detailsId && !visibleDay && !editing && <TaskDetails key={detailsId} taskId={detailsId} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={closeDay} onBack={day ? () => setDetailsId(null) : undefined} onAction={act} />}
    {editing && <TaskFormDialog key={editing.record.id} isOpen editing={editing} onClose={finishEditing} onSaved={finishEditing} />}
    {capture && <TaskFormDialog key={capture.id} isOpen initialDate={capture.date} onClose={() => setCapture(null)}
      onSaved={task => {
        onTaskSaved(task);
        setCapture(current => current?.id === capture.id ? null : current);
      }} />}
  </section>;
}
