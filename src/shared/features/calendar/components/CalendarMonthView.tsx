// Saved tasks and events with responsive month/week states, selected-day content and shared actions.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { fromDate, getWeeksInMonth, toCalendarDate, type CalendarDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useVerticalSwipe } from '../../../gestures/useVerticalSwipe';
import { useWeekStart } from '../../../shell/devicePreferences';
import { useNow } from '../../../time/useNow';
import { useTaskList } from '../../entries/useTaskList';
import { TaskFormDialog } from '../../entries/components/TaskFormDialog';
import { ReviewChanges } from '../../entries/components/ReviewChanges';
import { EntryDetails } from '../../entries/components/EntryDetails';
import { TaskActionNotices } from '../../entries/components/TaskActionNotices';
import { TaskEditor, type TaskEditorState } from '../../entries/components/TaskEditor';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import type { EditableEntry, EntryRef, SavedEntry } from '../../entries/taskActions';
import type { EntryListData } from '../../entries/taskList';
import { useTaskActions } from '../../entries/useTaskActions';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { calendarMonthDays, dayEntries } from '../calendarMonth';
import { dayCapacity } from '../dayCapacity';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarDayView } from './CalendarDayView';
import { CalendarViewSelect } from './CalendarViewSelect';
import { calendarLayouts, canSwipeCalendar, navigateCalendar, stepCalendarLayout, type CalendarLayout, type CalendarPlace } from '../calendarLayout';
import styles from './CalendarMonth.module.css';

const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });

const noEntries: EntryListData = { tasks: [], events: [], modules: [] };

// How far a finger moves between two states, as a share of the calendar's height.
const dragPerStage = 0.4;

type CalendarMonthViewProps = {
  narrow: boolean;
  /** The page area whose vertical swipes change the narrow calendar's view; without it, only buttons do. */
  swipeArea?: RefObject<HTMLElement | null>;
  onEntrySaved(entry: SavedEntry): void;
  presentation: Presentation;
  /** Opens the view's own Add page; without it, Add opens a dialog. */
  onAdd?(date: CalendarDate): void;
  initialPlace?: CalendarPlace;
  onPlaceChange?(place: CalendarPlace): void;
  onEditingChange?(editor: TaskEditorState | null): void;
};

export function CalendarMonthView({ narrow, swipeArea, onEntrySaved, presentation, onAdd, initialPlace, onPlaceChange, onEditingChange }: CalendarMonthViewProps) {
  const wide = !narrow;
  const now = useNow();
  const weekStart = useWeekStart();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = toCalendarDate(fromDate(now, timeZone));
  const [month, setMonth] = useState(() => initialPlace?.month ?? today.set({ day: 1 }));
  const [selected, setSelected] = useState(() => initialPlace?.selected ?? today);
  const [layout, setLayout] = useState<CalendarLayout>(initialPlace?.layout ?? 'compact');
  useEffect(() => { onPlaceChange?.({ month, selected, layout }); }, [month, selected, layout, onPlaceChange]);
  const inlineDay = !wide && layout !== 'expanded';
  const [capture, setCapture] = useState<{ id: string; date: CalendarDate } | null>(null);
  const [details, setDetails] = useState<EntryRef | null>(null);
  const [day, setDay] = useState<CalendarDate | null>(null);
  const visibleDay = inlineDay ? selected : day;
  const calendar = useRef<HTMLElement>(null);
  const [measured, setMeasured] = useState<Parameters<typeof dayCapacity>[0]>(null);
  // The narrow calendar always measures its Expanded month, so a swipe never changes which entries are shown.
  const measureGrid = useCallback((grid: HTMLDivElement | null) => {
    if (!grid) return;
    const area = narrow ? grid.parentElement! : grid;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(grid);
      const size = (name: string) => parseFloat(style.getPropertyValue(name));
      // The weekday headings and outline sit above and around the week rows, and the narrow calendar has its toolbar above.
      const height = area.clientHeight - size('--schedule-header') - size('--outline-size') - (narrow ? size('--toolbar-space') : 0);
      const next = { height, line: size('--day-line'), space: size('--day-space') };
      setMeasured(last => last?.height === next.height && last.line === next.line && last.space === next.space ? last : next);
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [narrow]);
  const triggerId = useRef<string | null>(null);
  const dayTrigger = useRef<string | null>(null);
  const restoreFocus = () => requestAnimationFrame(() => {
    const row = [...calendar.current?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []]
      .find(element => element.dataset.taskId === triggerId.current);
    // The wide grid hides a date's own button but can show one for its further events.
    const dateButton = [...calendar.current?.querySelectorAll<HTMLElement>('[data-day-trigger]') ?? []]
      .find(element => element.dataset.dayTrigger === dayTrigger.current && element.getClientRects().length);
    const target = dayTrigger.current ? dateButton : row?.querySelector<HTMLElement>('button');
    if (target?.getClientRects().length) target.focus();
    else calendar.current?.querySelector<HTMLElement>('[aria-label="Today"]')?.focus();
  });
  const actions = useTaskActions(({ kind, entry }) => {
    if (kind === 'deleted') setDetails(null);
    if (kind === 'deleted' && !visibleDay) restoreFocus();
    // Closing the editor returns to the details, also when it was opened from a card.
    if (kind === 'review-opened') triggerId.current = entry.id;
    if (kind === 'edit-opened') { triggerId.current = entry.id; setDetails(entry); }
  });
  const { busy, editing, reviewing, failure } = actions;
  const { query, retry } = useTaskList();
  // A deletion or deadline edit can remove the card while details are closing.
  useEffect(() => {
    if (!details && !editing && !reviewing && !visibleDay && (triggerId.current || dayTrigger.current) && document.activeElement === document.body) restoreFocus();
  }, [query, details, editing, reviewing, visibleDay]);
  const monthLabel = monthFormat.format(month.toDate('UTC'));
  const headingMeasure = monthFormat.format(month.set({ month: 9 }).toDate('UTC'));
  const data = query.status === 'loaded' ? query.value : noEntries;
  const weeks = calendarMonthDays(month, data, timeZone, { weekStart,
    capacity: dayCapacity(measured, getWeeksInMonth(month, 'en-GB', weekStart), wide ? 'wide' : 'narrow') });
  const act = (entry: EditableEntry, action: TaskAction) => { void actions.act({ kind: entry.kind, id: entry.item.record.id }, action, entry); };
  const openEntry = (entry: EntryRef) => { triggerId.current = entry.id; actions.clearFailure(); setDetails(entry); };
  const addOn = onAdd ?? ((date: CalendarDate) => setCapture({ id: crypto.randomUUID(), date }));
  const closeDay = () => { setDay(null); setDetails(null); restoreFocus(); };
  const chooseDate = (date: CalendarDate) => {
    dayTrigger.current = date.toString();
    setSelected(date);
    actions.clearFailure();
    if (wide || layout === 'expanded') setDay(date);
    else { setDetails(null); setMonth(date.set({ day: 1 })); }
  };
  const move = (direction: -1 | 1) => {
    const next = navigateCalendar({ month, selected }, wide ? 'expanded' : layout, direction);
    setMonth(next.month);
    setSelected(next.selected);
    setDetails(null);
  };
  const changeLayout = (value: CalendarLayout) => {
    setLayout(value);
    setMonth(selected.set({ day: 1 }));
    setDay(null);
    if (value === 'expanded' || layout === 'expanded') setDetails(null);
  };
  useVerticalSwipe(swipeArea ?? calendar, {
    enabled: narrow && swipeArea !== undefined && !editing && !reviewing,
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
  const taskNotices = <TaskActionNotices actions={actions} className={styles.notice} showFailure={!details && !reviewing} />;
  const dayNotice = <>{query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Retry</Button>}>Couldn’t load the calendar on this device.</InlineNotice>}{taskNotices}</>;
  const dayProps = { modules: data.modules, now, presentation, busy, status: query.status, failure,
    onDateChange: (date: CalendarDate) => { setDay(date); setSelected(date); },
    onBack: () => setDetails(null), onDetailAction: act, onOpenEntry: openEntry,
    onAction: (entry: EntryRef, action: TaskAction) => { void actions.act(entry, action); },
  };
  const editor = editing && <TaskEditor actions={actions} presentation={presentation} onEditingChange={onEditingChange} />;

  if (presentation === 'sheet' && editing) return editor;

  return <section ref={calendar} className={styles.calendar} aria-label="Calendar" data-mode={wide ? undefined : layout}>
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
        onPress={() => { setMonth(today.set({ day: 1 })); setSelected(today); setDetails(null); }}>{today.day}</Button>
    </div>
    {!visibleDay && query.status === 'loading' && <p role="status">Loading calendar…</p>}
    {!visibleDay && query.status === 'failed' && <div className={styles.notice}><InlineNotice tone="error"
      action={<Button variant="text" expandTouchTarget onPress={retry}>Retry</Button>}>Couldn’t load the calendar on this device.</InlineNotice></div>}
    {!visibleDay && taskNotices}
    <CalendarMonthGrid ref={measureGrid} weeks={weeks} modules={data.modules} monthLabel={monthLabel} today={today} now={now} timeZone={timeZone}
      layout={wide ? undefined : layout} selected={wide ? undefined : selected}
      onAdd={addOn}
      onOpenEntry={entry => { dayTrigger.current = null; openEntry(entry); }}
      onOpenDay={chooseDate} />
    {narrow && !editing && <CalendarDayView {...dayProps} date={selected} {...dayEntries(selected, data, timeZone)} inline isInert={!inlineDay}
      swipe={!swipeArea ? undefined : layout === 'week' || details ? 'scroll' : 'page'} details={inlineDay ? details : null}
      onAdd={() => addOn(selected)} onClose={() => setDetails(null)} notice={inlineDay && dayNotice} />}
    {!inlineDay && day && !editing && !reviewing && <CalendarDayView {...dayProps} date={day} {...dayEntries(day, data, timeZone)} details={details}
      onAdd={() => addOn(day)} onClose={closeDay} notice={dayNotice} />}
    {details && !visibleDay && !editing && !reviewing && <EntryDetails key={details.id} entry={details} modules={data.modules} presentation={presentation}
      busy={busy} failure={failure} onClose={closeDay} onAction={act} />}
    {editor}
    {reviewing && <ReviewChanges actions={actions} entry={reviewing} modules={data.modules} now={now} presentation={presentation} />}
    {capture && <TaskFormDialog key={capture.id} isOpen initialDate={capture.date} onClose={() => setCapture(null)}
      onSaved={entry => {
        onEntrySaved(entry);
        setCapture(current => current?.id === capture.id ? null : current);
      }} />}
  </section>;
}
