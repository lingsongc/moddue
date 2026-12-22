// Feature cards, rows and views on the Components page, shown with sample records and no saved data.
import { useState, type CSSProperties } from 'react';
import { Folder } from '@keyline-icons/react/fill';
import { getLocalTimeZone, today, type CalendarDate } from '@internationalized/date';
import { GoogleButton } from '../../../shared/features/account/components/GoogleButton';
import { syncPresentation } from '../../../shared/features/account/components/syncStatusDisplay';
import type { HandbookRecord, ModuleRecord } from '../../../shared/features/academic/domain/academicRecords';
import { calendarMonthDays, dayEntries } from '../../../shared/features/calendar/calendarMonth';
import type { CalendarLayout } from '../../../shared/features/calendar/calendarLayout';
import { CalendarDayView } from '../../../shared/features/calendar/components/CalendarDayView';
import { CalendarMonthGrid, EventBarItem, TaskItem } from '../../../shared/features/calendar/components/CalendarMonthGrid';
import { CalendarViewSelect } from '../../../shared/features/calendar/components/CalendarViewSelect';
import calendarStyles from '../../../shared/features/calendar/components/CalendarMonth.module.css';
import { EventCard } from '../../../shared/features/events/components/EventCard';
import { EventRow } from '../../../shared/features/events/components/EventRow';
import type { ListedEvent } from '../../../shared/features/events/data-access/eventRepository';
import type { EventRecord } from '../../../shared/features/events/domain/event';
import { FileGrid, FileRow } from '../../../shared/features/files/components/FileRow';
import { FileItem } from '../../../shared/features/files/components/FileItem';
import type { ListedFile } from '../../../shared/features/files/data-access/attachmentRepository';
import { useAcademicTerminology } from '../../../shared/features/handbooks/academicTerminology';
import { HandbookCard } from '../../../shared/features/handbooks/components/HandbookCard';
import { SetupSteps } from '../../../shared/features/handbooks/components/SetupSteps';
import { GeneralCard } from '../../../shared/features/modules/components/GeneralCard';
import { ModuleCard } from '../../../shared/features/modules/components/ModuleCard';
import { TaskCard } from '../../../shared/features/tasks/components/TaskCard/TaskCard';
import { TaskRow } from '../../../shared/features/tasks/components/TaskRow/TaskRow';
import type { ListedTask } from '../../../shared/features/tasks/data-access/taskRepository';
import { createDeadline, type TaskRecord } from '../../../shared/features/tasks/domain/task';
import { ModuleSection } from '../../../shared/features/timetable/components/ModuleSection';
import { ClassBlock, TimetableGrid } from '../../../shared/features/timetable/components/TimetableGrid/TimetableGrid';
import timetableStyles from '../../../shared/features/timetable/components/TimetableGrid/TimetableGrid.module.css';
import type { ModuleDraft, SessionDraft } from '../../../shared/features/timetable/timetableDraft';
import { useWeekStart } from '../../../shared/shell/devicePreferences';
import { useNow } from '../../../shared/time/useNow';
import { PreviewRow } from './PreviewRow';
import styles from './ComponentPreview.module.css';

const timeZone = getLocalTimeZone();
const sampleDay = today(timeZone);
// The middle of the month, so every calendar sample stays inside it.
const calendarDay = sampleDay.set({ day: 15 });
const sampleModules: ModuleDraft[] = [
  { id: 'cs2040s', code: 'CS2040S', title: 'Data Structures and Algorithms', colour: 'sky' },
  { id: 'ma1521', code: 'MA1521', title: 'Calculus for Computing', colour: 'rose' },
  { id: 'cs2100', code: 'CS2100', title: 'Computer Organisation', colour: 'green' },
  { id: 'es2660', code: 'ES2660', title: 'Communicating in the Information Age', colour: 'ochre' },
];
const sampleSessions: SessionDraft[] = [
  sampleClass('1', 'cs2040s', 'monday', 10, 12, 'Lecture', 'LT19'),
  sampleClass('2', 'ma1521', 'monday', 14, 16, 'Lecture', 'LT27'),
  sampleClass('3', 'cs2100', 'tuesday', 12, 14, 'Lecture', 'I3-AUD'),
  sampleClass('4', 'cs2040s', 'tuesday', 15, 16, 'Tutorial', 'COM1-0208', 'T03'),
  sampleClass('5', 'es2660', 'wednesday', 10, 12, 'Sectional', 'UTSRC-SR3', 'G07'),
  sampleClass('6', 'ma1521', 'wednesday', 11, 12, 'Tutorial', 'S17-0405', 'T12'),
  sampleClass('7', 'cs2100', 'thursday', 9, 10, 'Tutorial', 'COM1-0113'),
  sampleClass('8', 'cs2040s', 'thursday', 13, 15, 'Lab', 'COM1-B110', 'B05'),
  sampleClass('9', 'es2660', 'friday', 14, 16, 'Sectional', 'UTSRC-SR3', 'G07'),
];
const base = { schemaVersion: 1 as const, appDataId: 'sample' };
const moduleRecords: ModuleRecord[] = sampleModules.map(({ id, code, title, colour }) => ({ ...base, id, handbookId: 'sample', code, name: title, colour }));
const handbook: HandbookRecord = { ...base, id: 'sample', name: 'NUS Year 2 Semester 1', educationLevel: 'university', studyYear: 2,
  academicPeriod: 'semester-1', academicYear: null, institution: 'nus', programmeOrLevel: null,
  startDate: sampleDay.subtract({ days: 60 }).toString(), endDate: sampleDay.add({ days: 70 }).toString(),
  teachingPeriod: { start: sampleDay.subtract({ days: 55 }).toString(), end: sampleDay.add({ days: 45 }).toString() },
  specialWeeks: [{ kind: 'recess', start: sampleDay.subtract({ days: 18 }).toString(), end: sampleDay.subtract({ days: 10 }).toString() }] };
const emptyHandbook: HandbookRecord = { ...handbook, id: 'empty', name: 'NUS Year 1 Semester 2', studyYear: 1, startDate: null, endDate: null, teachingPeriod: null, specialWeeks: [] };
const event: EventRecord = { ...base, id: 'sample', title: 'Hackathon', moduleId: null,
  when: { allDay: true, startDate: sampleDay.add({ days: 2 }).toString(), endDate: sampleDay.add({ days: 4 }).toString() } };
const tasks: ListedTask[] = [
  sampleTask('Problem set 3', 'cs2040s', 0), sampleTask('Revision quiz', 'ma1521', 0), sampleTask('Lab report', 'cs2100', 0),
  sampleTask('Essay draft', 'es2660', 0), sampleTask('Tutorial 5', 'ma1521', -6, 'done'), sampleTask('Email tutor', null, 5),
];
const events: ListedEvent[] = [
  { createdAt: 0, record: { ...event, moduleId: 'cs2040s', when: { allDay: true, startDate: calendarDay.subtract({ days: 1 }).toString(), endDate: calendarDay.add({ days: 1 }).toString() } } },
  { createdAt: 1, record: { ...event, id: 'camp', title: 'Reading camp', moduleId: 'es2660', when: { allDay: true, startDate: calendarDay.add({ days: 7 }).toString(), endDate: calendarDay.add({ days: 10 }).toString() } } },
];
const syncStatuses = [{ kind: 'local' }, { kind: 'syncing' }, { kind: 'synced' }, { kind: 'unsynced', reason: 'pending' }, { kind: 'unsynced', reason: 'failed' }] as const;
const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const ignore = () => {};
const sampleFiles: ListedFile[] = ['Lecture.pdf', 'Weekly_study-plan.notes.final.png', 'A_very_long_filename-for_checking_the_two_line_ellipsis.pdf'].map((filename, index) => ({
  attachment: { ...base, id: `sample-file-${index}`, moduleId: null, filename },
  version: { ...base, id: `sample-version-${index}`, attachmentId: `sample-file-${index}`,
    mimeType: filename.endsWith('.png') ? 'image/png' : 'application/pdf', byteSize: 47104,
    contentHash: { algorithm: 'sha256', value: '0'.repeat(64) }, contentRef: `sample-content-${index}`, createdAt: sampleDay.toDate('UTC').toISOString() },
  createdAt: 0, onDevice: true, transfer: { kind: 'none' }, availableOffline: null, links: 0,
}));

export function FeaturePreview() {
  const academicText = useAcademicTerminology();
  const now = useNow();
  const timetableClass = { session: sampleSessions[3], module: sampleModules[0], lane: 0, lanes: 1 };
  return <>
    <PreviewRow wide flush label="Folder row" target="[role='row']" contentTarget="[role='gridcell'] > span">
      <FileGrid label="Sample folders">
        <FileItem id="sample-folder" name="CS2040S Data Structures and Algorithms" icon={<Folder size={20} color="var(--module-sky)" />}
          description="3 files" meta="3 files" onOpen={ignore} />
      </FileGrid>
    </PreviewRow>
    {(['list', 'grid'] as const).map(mode => <PreviewRow key={mode} wide flush label={mode === 'list' ? 'File rows' : 'File grid'} target="[role='row']"
      contentTarget={mode === 'list' ? "[role='gridcell'] > span" : undefined}>
      <FileGrid label={`Sample files · ${mode}`} mode={mode}>
        {sampleFiles.map(file => <FileRow key={file.attachment.id} file={file} connected={false} mode={mode} onOpen={ignore} onAction={ignore}
          menu={[{ id: 'open', label: 'Open' }, { id: 'rename', label: 'Rename' }, { id: 'delete', label: 'Delete', isDestructive: true }]} />)}
      </FileGrid>
    </PreviewRow>)}
    <PreviewRow label="Task card">
      <TaskCard title="Problem set 3" moduleLabel="CS2040S" moduleColour="sky" typeLabel="Assignment" status="pending"
        now={now} onAction={() => {}} deadline={createDeadline(sampleDay.toString(), '23:59', timeZone)} />
    </PreviewRow>
    <PreviewRow label="Event card">
      <EventCard event={event} moduleLabel="CS2040S" moduleColour="sky" now={now} onAction={() => {}} />
    </PreviewRow>
    <PreviewRow label="Task and event rows" target="article">
      <div className={styles.taskList}>
        <TaskRow title="Problem set 3" moduleLabel="CS2040S" moduleColour="sky" typeLabel="Assignment" status="pending"
          now={now} onAction={() => {}} deadline={createDeadline(sampleDay.toString(), '23:59', timeZone)} />
        <TaskRow title="Revision quiz" moduleLabel="MA1521" moduleColour="rose" typeLabel="Quiz" status="ongoing"
          now={now} onAction={() => {}} deadline={createDeadline(sampleDay.subtract({ days: 1 }).toString(), '12:00', timeZone)} />
        <TaskRow title="Lab report" moduleLabel="MA1521" moduleColour="rose" typeLabel="Assignment" status="pending" hasConflicts
          now={now} onAction={() => {}} deadline={null} />
        <TaskRow title="Email tutor" moduleLabel="General" moduleColour={null} typeLabel="Admin" status="pending"
          now={now} onAction={() => {}} deadline={null} />
        <EventRow event={event} moduleLabel="CS2040S" moduleColour="sky" now={now} onAction={() => {}} />
      </div>
    </PreviewRow>
    <PreviewRow label="Calendar chip · task" target="li > *">
      <div className={calendarStyles.gridContainer}><ul className={calendarStyles.tasks}>
        <TaskItem task={tasks[0]} module={moduleRecords[0]} now={now} timeZone={timeZone} onOpenEntry={ignore} />
      </ul></div>
    </PreviewRow>
    <PreviewRow label="Calendar chip · completed task" target="li > *">
      <div className={calendarStyles.gridContainer}><ul className={calendarStyles.tasks}>
        <TaskItem task={tasks[4]} module={moduleRecords[1]} now={now} timeZone={timeZone} onOpenEntry={ignore} />
      </ul></div>
    </PreviewRow>
    <PreviewRow label="Calendar chip · event" target="li > *">
      <div className={calendarStyles.gridContainer}><ul className={calendarStyles.events} style={{ '--lanes': 1 } as CSSProperties}>
        <EventBarItem bar={{ event: events[1], start: 0, span: 1, lane: 0, continuesBefore: false }} module={moduleRecords[3]} now={now} timeZone={timeZone} outside={false} onOpenEntry={ignore} />
      </ul></div>
    </PreviewRow>
    <CalendarPreview now={now} />
    <PreviewRow label="Timetable class" target="li">
      <ul className={`${timetableStyles.timetable} ${styles.classBlocks}`}>
        <ClassBlock block={timetableClass} style={{ position: 'relative', insetBlockStart: 0, inlineSize: '100%' }} onSelectClass={ignore} />
      </ul>
    </PreviewRow>
    <PreviewRow label="Timetable class · clashing" target="li">
      <ul className={`${timetableStyles.timetable} ${styles.classBlocks}`}>
        <ClassBlock block={{ ...timetableClass, lanes: 2 }} style={{ position: 'relative', insetBlockStart: 0, inlineSize: '100%' }} onSelectClass={ignore} />
      </ul>
    </PreviewRow>
    <section className={styles.wide} aria-label="Timetable">
      <p className={styles.label}>Timetable</p>
      <TimetableGrid modules={sampleModules} sessions={sampleSessions} onSelectClass={ignore} />
    </section>
    <ManualModulePreview />
    <PreviewRow label="Handbook card" target="button"><div>
      <HandbookCard handbook={handbook} modules={moduleRecords} current today={sampleDay} onPress={ignore} />
    </div></PreviewRow>
    <PreviewRow label="Handbook card · no dates" target="button"><div>
      <HandbookCard handbook={emptyHandbook} modules={[]} current={false} today={sampleDay} onPress={ignore} />
    </div></PreviewRow>
    <PreviewRow label="General card" target="button"><GeneralCard unfinished={3} onPress={ignore} /></PreviewRow>
    <PreviewRow label={academicText('Module card')} target="button"><div className={styles.moduleCard}>
      <ModuleCard module={moduleRecords[0]} classCount={3} onPress={ignore} />
    </div></PreviewRow>
    <PreviewRow label="Setup steps · horizontal" target="li > span"><SetupSteps current={2} orientation="horizontal" /></PreviewRow>
    <PreviewRow label="Setup steps · vertical" target="li > span"><SetupSteps current={2} orientation="vertical" /></PreviewRow>
    <PreviewRow label="Google button" target="button"><GoogleButton onPress={ignore} /></PreviewRow>
    <PreviewRow label="Sync status" target="svg"><div className={styles.buttons}>{syncStatuses.map(status => {
      const { icon: Icon, label } = syncPresentation(status);
      return <Icon key={label} size={24} role="img" aria-label={label} />;
    })}</div></PreviewRow>
  </>;
}

// The month grid at both widths; choosing a day opens its dialog in the wide one and fills the narrow one's day.
function CalendarPreview({ now }: { now: Date }) {
  const weekStart = useWeekStart();
  const [layout, setLayout] = useState<CalendarLayout>('compact');
  const [selected, setSelected] = useState(calendarDay);
  const [day, setDay] = useState<CalendarDate | null>(null);
  const weeks = (capacity: number) => calendarMonthDays(calendarDay, { tasks, events }, timeZone, { weekStart, capacity });
  const grid = { modules: moduleRecords, monthLabel: monthFormat.format(calendarDay.toDate('UTC')), today: sampleDay, now, timeZone };
  const dayView = (date: CalendarDate) => ({ ...dayEntries(date, { tasks, events }, timeZone), date, modules: moduleRecords, now, presentation: 'dialog' as const, busy: false, status: 'loaded' as const,
    onBack: ignore, onDetailAction: ignore, onOpenEntry: ignore, onAction: ignore, onAdd: ignore });

  return <>
    <section className={styles.wide} aria-label="Calendar · wide">
      <p className={styles.label}>Calendar · wide</p>
      <div className={styles.calendarWide}><CalendarMonthGrid {...grid} weeks={weeks(3)} onAdd={ignore} onOpenEntry={ignore} onOpenDay={setDay} /></div>
    </section>
    <PreviewRow label="Calendar · narrow" values="Month and day, Week and day or Expanded month, chosen with the button above it">
      <CalendarViewSelect layout={layout} onChange={setLayout} />
      <div className={styles.calendarNarrow}>
        <div className={calendarStyles.calendar} data-mode={layout}>
          <CalendarMonthGrid {...grid} weeks={weeks(2)} layout={layout} selected={selected} onOpenDay={setSelected} />
          <CalendarDayView {...dayView(selected)} inline isInert={layout === 'expanded'} onDateChange={setSelected} onClose={ignore} />
        </div>
      </div>
    </PreviewRow>
    {day && <CalendarDayView {...dayView(day)} onDateChange={setDay} onClose={() => setDay(null)} />}
  </>;
}

// A module in the Manual timetable editor; its edits last until the page closes.
function ManualModulePreview() {
  const [module, setModule] = useState(sampleModules[0]);
  const [classes, setClasses] = useState(() => sampleSessions.filter(item => item.moduleId === module.id));
  const [expanded, setExpanded] = useState(false);
  const [openClassId, setOpenClassId] = useState<string | null>(null);
  const label = useAcademicTerminology()('Manual timetable module');
  return <section className={styles.wide} aria-label={label}>
    <p className={styles.label}>{label}</p>
    <ModuleSection module={module} index={0} classes={classes} expanded={expanded} usesCodes classTypes={['Lecture', 'Tutorial', 'Lab']} weekCount={13} error={null}
      newClassId={null} openClassId={openClassId} onToggleClass={id => setOpenClassId(current => current === id ? null : id)} saving={false} toggleRef={null}
      onToggle={() => setExpanded(value => !value)} onRemove={ignore} onChange={change => setModule(current => ({ ...current, ...change }))} onDone={() => setExpanded(false)}
      onAddClass={() => {
        const added = sampleClass(crypto.randomUUID(), module.id, 'monday', 9, 10, '', '');
        setClasses(items => [...items, added]);
        setOpenClassId(added.id);
      }}
      onChangeClass={(id, change) => setClasses(items => items.map(item => item.id === id ? { ...item, ...change } : item))}
      onRemoveClass={id => setClasses(items => items.filter(item => item.id !== id))} />
  </section>;
}

function sampleTask(title: string, moduleId: string | null, dayOffset: number, status: TaskRecord['status'] = 'pending'): ListedTask {
  return { createdAt: 0, record: { ...base, id: title, title, moduleId, category: 'assignment', status, description: null,
    deadline: createDeadline(calendarDay.add({ days: dayOffset }).toString(), '23:59', timeZone) } };
}

function sampleClass(id: string, moduleId: string, day: string, startHour: number, endHour: number, type: string, location: string, group = ''): SessionDraft {
  return { id, moduleId, day, start: startHour * 60, end: endHour * 60, location, type, group };
}
