// Saved deadlines with responsive month/week states, selected-day content and shared task actions.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { fromDate, toCalendarDate, type CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useVerticalSwipe } from '../../../gestures/useVerticalSwipe';
import { useNow } from '../../../time/useNow';
import { useTaskList } from '../../tasks/useTaskList';
import { TaskFormDialog } from '../../tasks/components/TaskFormDialog';
import { TaskDetails } from '../../tasks/components/TaskDetails';
import { TaskActionNotices } from '../../tasks/components/TaskActionNotices';
import { TaskEditor, type TaskEditorState } from '../../tasks/components/TaskEditor';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { EditableTask } from '../../tasks/data-access/taskRepository';
import { useTaskActions } from '../../tasks/useTaskActions';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import type { TaskRecord } from '../../tasks/domain/task';
import { calendarMonthDays } from '../calendarMonth';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarDayView } from './CalendarDayView';
import { CalendarViewSelect } from './CalendarViewSelect';
import { calendarLayouts, canSwipeCalendar, navigateCalendar, stepCalendarLayout, type CalendarLayout } from '../calendarLayout';
import styles from './CalendarMonth.module.css';

const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });

// How far a finger moves between two states, as a share of the calendar's height.
const dragPerStage = 0.4;

type CalendarMonthViewProps = {
  narrow: boolean;
  /** The page area whose vertical swipes change the narrow calendar's view; without it, only buttons do. */
  swipeArea?: RefObject<HTMLElement | null>;
  onTaskSaved(task: TaskRecord): void;
  presentation: Presentation;
  onEditingChange?(editor: TaskEditorState | null): void;
};

export function CalendarMonthView({ narrow, swipeArea, onTaskSaved, presentation, onEditingChange }: CalendarMonthViewProps) {
  const wide = !narrow;
  const now = useNow();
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
  const calendar = useRef<HTMLElement>(null);
  const triggerId = useRef<string | null>(null);
  const dayTrigger = useRef<string | null>(null);
  const restoreFocus = () => requestAnimationFrame(() => {
    const row = [...calendar.current?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []]
      .find(element => element.dataset.taskId === triggerId.current);
    const dateButton = [...calendar.current?.querySelectorAll<HTMLElement>('[data-day-trigger]') ?? []]
      .find(element => element.dataset.dayTrigger === dayTrigger.current);
    const target = dayTrigger.current ? dateButton : row?.querySelector<HTMLElement>('button');
    if (target?.getClientRects().length) target.focus();
    else calendar.current?.querySelector<HTMLElement>('[aria-label="Today"]')?.focus();
  });
  const actions = useTaskActions(({ kind, id }) => {
    if (kind === 'deleted') setDetailsId(null);
    if ((kind === 'deleted' || kind === 'restored') && !visibleDay) restoreFocus();
    // Closing the editor returns to the task's details, also when it was opened from a card.
    if (kind === 'edit-opened') { triggerId.current = id; setDetailsId(id); }
  });
  const { busy, editing, failure } = actions;
  const { query, retry } = useTaskList();
  // A deletion or deadline edit can remove the card while details are closing.
  useEffect(() => {
    if (!detailsId && !editing && !visibleDay && (triggerId.current || dayTrigger.current) && document.activeElement === document.body) restoreFocus();
  }, [query, detailsId, editing, visibleDay]);
  const monthLabel = monthFormat.format(month.toDate('UTC'));
  const headingMeasure = monthFormat.format(month.set({ month: 9 }).toDate('UTC'));
  const data = query.status === 'loaded' ? query.value : { tasks: [], modules: [] };
  const weeks = calendarMonthDays(month, data.tasks, timeZone);
  const tasksOn = (date: CalendarDate) => calendarMonthDays(date, data.tasks, timeZone).flat().find(item => item.date.compare(date) === 0)!.tasks;
  const act = (task: EditableTask, action: TaskAction) => { void actions.act(task.record.id, action, task); };
  const addTaskOn = (date: CalendarDate) => setCapture({ id: crypto.randomUUID(), date });
  const closeDay = () => { setDay(null); setDetailsId(null); restoreFocus(); };
  const chooseDate = (date: CalendarDate) => {
    dayTrigger.current = date.toString();
    setSelected(date);
    actions.clearFailure();
    if (layout === 'expanded') setDay(date);
    else { setDetailsId(null); setMonth(date.set({ day: 1 })); }
  };
  const move = (direction: -1 | 1) => {
    const next = navigateCalendar({ month, selected }, wide ? 'expanded' : layout, direction);
    setMonth(next.month);
    setSelected(next.selected);
    setDetailsId(null);
  };
  const changeLayout = (value: CalendarLayout) => {
    setLayout(value);
    setMonth(selected.set({ day: 1 }));
    setDay(null);
    if (value === 'expanded' || layout === 'expanded') setDetailsId(null);
  };
  useVerticalSwipe(swipeArea ?? calendar, {
    enabled: narrow && swipeArea !== undefined && !editing,
    canSwipe: (direction, target) => {
      const scroller = target.closest<HTMLElement>('[data-swipe="scroll"]');
      return canSwipeCalendar(layout, direction, scroller && { scrolled: scroller.scrollTop > 0 });
    },
    onMove: distance => {
      const element = calendar.current;
      if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      // The stage follows the finger without rendering, up to one state either way.
      const stage = calendarLayouts.indexOf(layout);
      const moved = Math.max(-1, Math.min(1, -distance / (element.clientHeight * dragPerStage)));
      element.dataset.dragging = '';
      element.style.setProperty('--calendar-stage', String(Math.max(0, Math.min(calendarLayouts.length - 1, stage + moved))));
    },
    onEnd: direction => {
      delete calendar.current?.dataset.dragging;
      calendar.current?.style.removeProperty('--calendar-stage');
      if (direction) changeLayout(stepCalendarLayout(layout, direction));
    },
  });
  const taskNotices = <TaskActionNotices actions={actions} className={styles.notice} showFailure={!detailsId} />;
  const dayNotice = <>{query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load calendar deadlines on this device.</InlineNotice>}{taskNotices}</>;
  const dayProps = { modules: data.modules, now, presentation, busy, status: query.status, failure,
    onDateChange: (date: CalendarDate) => { setDay(date); setSelected(date); },
    onBack: () => setDetailsId(null), onDetailAction: act,
    onOpenTask: (id: string) => { triggerId.current = id; actions.clearFailure(); setDetailsId(id); },
    onAction: (id: string, action: TaskAction) => { void actions.act(id, action); },
  };
  const editor = editing && <TaskEditor actions={actions} presentation={presentation} onEditingChange={onEditingChange} />;

  if (presentation === 'sheet' && editing) return editor;

  return <section ref={calendar} className={styles.calendar} aria-label="Deadline calendar" data-mode={wide ? undefined : layout}>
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
      {narrow && swipeArea && <div className={styles.assistiveView}>
        <CalendarViewSelect layout={layout} onChange={changeLayout} />
      </div>}
      <Button variant="outline" width={40} padding={0} aria-label="Today" expandTouchTarget
        onPress={() => { setMonth(today.set({ day: 1 })); setSelected(today); setDetailsId(null); }}>{today.day}</Button>
    </div>
    {!visibleDay && query.status === 'loading' && <p role="status">Loading calendar deadlines…</p>}
    {!visibleDay && query.status === 'failed' && <div className={styles.notice}><InlineNotice tone="error"
      action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load calendar deadlines on this device.</InlineNotice></div>}
    {!visibleDay && taskNotices}
    <CalendarMonthGrid weeks={weeks} modules={data.modules} monthLabel={monthLabel} today={today} now={now} timeZone={timeZone}
      layout={wide ? undefined : layout} selected={wide ? undefined : selected}
      onAddTask={addTaskOn}
      onOpenTask={id => { dayTrigger.current = null; triggerId.current = id; actions.clearFailure(); setDetailsId(id); }}
      onOpenDay={chooseDate} />
    {narrow && !editing && <CalendarDayView {...dayProps} date={selected} tasks={tasksOn(selected)} inline isInert={!inlineDay}
      swipe={!swipeArea ? undefined : layout === 'week' || detailsId ? 'scroll' : 'page'} detailsId={inlineDay ? detailsId : null}
      onAddTask={() => addTaskOn(selected)} onClose={() => setDetailsId(null)} notice={inlineDay && dayNotice} />}
    {!inlineDay && day && !editing && <CalendarDayView {...dayProps} date={day} tasks={tasksOn(day)} detailsId={detailsId}
      onAddTask={() => addTaskOn(day)} onClose={closeDay} notice={dayNotice} />}
    {detailsId && !visibleDay && !editing && <TaskDetails key={detailsId} taskId={detailsId} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={closeDay} onAction={act} />}
    {editor}
    {capture && <TaskFormDialog key={capture.id} isOpen initialDate={capture.date} onClose={() => setCapture(null)}
      onSaved={task => {
        onTaskSaved(task);
        setCapture(current => current?.id === capture.id ? null : current);
      }} />}
  </section>;
}
