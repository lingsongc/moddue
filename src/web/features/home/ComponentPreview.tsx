// Temporary preview of the shared components with their measured sizes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Book, Calendar, CalendarClock, Home, LogOut, Notebook, Plus, RefreshCw, SunMoon } from '@keyline-icons/react';
import { Calendar as CalendarFill, Home as HomeFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';
import type { TimeValue } from 'react-aria-components';
import { getLocalTimeZone, today } from '@internationalized/date';
import { Button } from '../../../shared/components/Button/Button';
import { TextField } from '../../../shared/components/Fields/TextField';
import { Selector } from '../../../shared/components/Fields/Selector';
import { DatePicker } from '../../../shared/components/Fields/DatePicker';
import { DateRangePicker } from '../../../shared/components/Fields/DateRangePicker';
import { TimePicker } from '../../../shared/components/Fields/TimePicker';
import { Checkbox } from '../../../shared/components/Checkbox/Checkbox';
import { Switch } from '../../../shared/components/Switch/Switch';
import { RadioGroup } from '../../../shared/components/RadioGroup/RadioGroup';
import { Tabs } from '../../../shared/components/Tabs/Tabs';
import { ActionMenu } from '../../../shared/components/ActionMenu/ActionMenu';
import { FeatureTiles } from '../../../shared/components/FeatureTile/FeatureTile';
import { ListGroup, ListRow } from '../../../shared/components/ListRow/ListRow';
import { Dialog, ConfirmationDialog } from '../../../shared/components/Dialog/Dialog';
import { StatusBadge, type StatusTone } from '../../../shared/components/StatusBadge/StatusBadge';
import { FilterChips } from '../../../shared/components/FilterChips/FilterChips';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { Spinner } from '../../../shared/components/Loading/Spinner';
import { ProgressBar } from '../../../shared/components/Loading/ProgressBar';
import { TaskCard } from '../../../shared/features/tasks/components/TaskCard/TaskCard';
import { EventCard } from '../../../shared/features/events/components/EventCard';
import { EventRow } from '../../../shared/features/events/components/EventRow';
import type { EventRecord } from '../../../shared/features/events/domain/event';
import { TaskRow } from '../../../shared/features/tasks/components/TaskRow/TaskRow';
import { createDeadline } from '../../../shared/features/tasks/domain/task';
import { moduleColours, type ModuleDraft, type SessionDraft } from '../../../shared/features/timetable/timetableDraft';
import { TimetableGrid } from '../../../shared/features/timetable/components/TimetableGrid/TimetableGrid';
import styles from './ComponentPreview.module.css';
import { useAcademicTerminology } from '../../../shared/features/handbooks/academicTerminology';

const tones: StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];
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

const sampleDay = today(getLocalTimeZone());
const sampleEvent: EventRecord = { schemaVersion: 1, id: 'sample', appDataId: 'sample', title: 'Hackathon', moduleId: null,
  when: { allDay: true, startDate: sampleDay.add({ days: 2 }).toString(), endDate: sampleDay.add({ days: 4 }).toString() } };

export function ComponentPreview() {
  const academicText = useAcademicTerminology();
  const [dialog, setDialog] = useState<'small' | 'large' | 'confirmation' | null>(null);
  const [time, setTime] = useState<TimeValue | null>(null);
  const [sortReversed, setSortReversed] = useState(false);

  return <div className={styles.preview}>
    {(['primary', 'tonal', 'plain', 'outline'] as const).map(variant =>
      <PreviewRow key={variant} label={`Button · ${variant}`}>
        <Button variant={variant} expandTouchTarget icon={<Plus size={16} />}>
          Button
        </Button>
      </PreviewRow>)}
    <PreviewRow label="Button · icon only"><Button iconOnly expandTouchTarget aria-label="Add" icon={<Plus size={16} />} /></PreviewRow>
    {(['left', 'center', 'right'] as const).map(textAlign =>
      <PreviewRow key={textAlign} label={`Button · fixed width, label ${textAlign}`}>
        <Button width={240} textAlign={textAlign} iconPosition={textAlign === 'right' ? 'right' : 'left'}
          icon={<Plus size={16} />}>Button</Button>
      </PreviewRow>)}
    <PreviewRow label="Icon"><Plus size={16} aria-label="Plus icon" role="img" /></PreviewRow>
    <PreviewRow label="Text field" target="input"><TextField label="Text Field" placeholder="Placeholder" /></PreviewRow>
    <PreviewRow label="Text field · multiline" target="textarea"><TextField label="Multiline Field" placeholder="Placeholder" multiline /></PreviewRow>
    <PreviewRow label="Selector" target="button"><Selector label="Selector" defaultSelectedKey="one"
      options={[{ id: 'one', label: 'Option One' }, { id: 'two', label: 'Option Two' }]} /></PreviewRow>
    <PreviewRow label="Date picker" target="[role='group']"><DatePicker label="Date Picker" /></PreviewRow>
    <PreviewRow label="Date range picker" target="[role='group']"><DateRangePicker label="Date Range" /></PreviewRow>
    <PreviewRow label="Time picker" target="[role='group']"><TimePicker label="Time Picker" value={time} onChange={setTime} /></PreviewRow>
    <PreviewRow label="Checkbox" target="[aria-hidden='true'] > span"><Checkbox defaultSelected>Checkbox</Checkbox></PreviewRow>
    <PreviewRow label="Switch" target="[aria-hidden='true'] > span"><Switch defaultSelected>Switch</Switch></PreviewRow>
    <PreviewRow label="Radio group" target="label [aria-hidden='true'] > span"><RadioGroup label="Radio Group"
      defaultValue="one" orientation="horizontal" options={[{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }]} /></PreviewRow>
    <PreviewRow label="Tabs" target="[role='tab']"><Tabs aria-label="Tabs" items={[
      { id: 'one', label: 'First', tone: 'error', children: null }, { id: 'two', label: 'Second', tone: 'info', children: null },
      { id: 'three', label: 'Third', tone: 'success', children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Icon tabs" target="[role='tablist']"><Tabs iconOnly aria-label="Icon tabs" items={[
      { id: 'home', label: 'Home view', icon: <Home size={20} />, selectedIcon: <HomeFill size={20} />, children: null },
      { id: 'calendar', label: 'Calendar view', icon: <Calendar size={20} />, selectedIcon: <CalendarFill size={20} />, children: null },
      { id: 'notes', label: 'Notes view', icon: <Notebook size={20} />, selectedIcon: <NotebookFill size={20} />, children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Icon button · sort direction" target="button"><Button iconOnly variant="tonal" height={32} iconSize={16} expandTouchTarget
      aria-label={sortReversed ? 'Sort ascending' : 'Sort descending'} icon={sortReversed ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
      onPress={() => setSortReversed(value => !value)} /></PreviewRow>
    <PreviewRow label="Action menu" target="button"><ActionMenu triggerLabel="Open action menu" onAction={() => {}}
      items={[{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', isDestructive: true }]} /></PreviewRow>
    {(['small', 'large', 'confirmation'] as const).map(size => <PreviewRow key={size} label={`Dialog · ${size}`}
      values={`Height: content · Width: up to ${size === 'large' ? 720 : 400}px · Corner radius: 24px · Padding: 24px`}>
      <Button variant="tonal" expandTouchTarget onPress={() => setDialog(size)}>
        {size === 'confirmation' ? 'Confirmation dialog' : size === 'small' ? 'Small dialog' : 'Large dialog'}
      </Button>
    </PreviewRow>)}
    <PreviewRow label="List rows" target="button">
      <ListGroup title="Group">
        <ListRow icon={<SunMoon size={20} />} label="With value" value="Value" opens onPress={() => {}} />
        <ListRow icon={<RefreshCw size={20} />} label="Pending" isPending onPress={() => {}} />
        <ListRow icon={<LogOut size={20} />} label="Destructive" tone="destructive" onPress={() => {}} />
      </ListGroup>
    </PreviewRow>
    <PreviewRow label="Feature tiles" target="button">
      <FeatureTiles features={[
        { id: 'handbooks', label: 'Handbooks', icon: Book, onPress: () => {} },
        { id: 'timetable', label: 'Timetable', icon: CalendarClock, onPress: () => {} },
      ]} />
    </PreviewRow>
    <PreviewRow label="Task card">
      <TaskCard title="Problem set 3" moduleLabel="CS2040S" moduleColour="sky" typeLabel="Assignment" status="pending"
        now={new Date()} onAction={() => {}} deadline={createDeadline(today(getLocalTimeZone()).toString(), '23:59', getLocalTimeZone())} />
    </PreviewRow>
    <PreviewRow label="Event card">
      <EventCard event={sampleEvent} moduleLabel="CS2040S" moduleColour="sky" now={new Date()} onAction={() => {}} />
    </PreviewRow>
    <PreviewRow label="Task and event rows" target="article">
      <div className={styles.taskList}>
        <TaskRow title="Problem set 3" moduleLabel="CS2040S" moduleColour="sky" typeLabel="Assignment" status="pending"
          now={new Date()} onAction={() => {}} deadline={createDeadline(today(getLocalTimeZone()).toString(), '23:59', getLocalTimeZone())} />
        <TaskRow title="Revision quiz" moduleLabel="MA1521" moduleColour="rose" typeLabel="Quiz" status="ongoing"
          now={new Date()} onAction={() => {}} deadline={createDeadline(today(getLocalTimeZone()).subtract({ days: 1 }).toString(), '12:00', getLocalTimeZone())} />
        <TaskRow title="Email tutor" moduleLabel="General" moduleColour={null} typeLabel="Admin" status="pending"
          now={new Date()} onAction={() => {}} deadline={null} />
        <EventRow event={sampleEvent} moduleLabel="CS2040S" moduleColour="sky" now={new Date()} onAction={() => {}} />
      </div>
    </PreviewRow>
    <PreviewRow label={academicText('Module colours')} values="Fill: --module-* · Text: --on-module">
      <div className={styles.swatches}>
        {moduleColours.map(({ id, label }) => <span key={id} className={styles.swatch}
          style={{ background: `var(--module-${id})` }}>{label}</span>)}
      </div>
    </PreviewRow>
    <section className={styles.wide} aria-label="Timetable">
      <p className={styles.label}>Timetable</p>
      <TimetableGrid modules={sampleModules} sessions={sampleSessions} />
    </section>
    <PreviewRow label="Filter chips · single selection" target="button">
      <FilterChips label="Task status filters" selectionMode="single" defaultSelectedKeys={['all']}
        options={[{ id: 'all', label: 'All' }, { id: 'pending', label: 'Pending' }, { id: 'completed', label: 'Completed' }]} />
    </PreviewRow>
    <PreviewRow label="Filter chips · multiple selection" target="button">
      <FilterChips label={academicText('Module filters')} selectionMode="multiple" defaultSelectedKeys={['cs', 'ma']}
        options={[{ id: 'cs', label: 'CS2040S' }, { id: 'ma', label: 'MA1521' }, { id: 'general', label: 'General' }]} />
    </PreviewRow>
    {tones.map(tone => <PreviewRow key={`badge-${tone}`} label={`Status badge · ${tone}`}><StatusBadge tone={tone}>Status</StatusBadge></PreviewRow>)}
    {tones.map(tone => <PreviewRow key={`notice-${tone}`} label={`Inline notice · ${tone}`}><InlineNotice tone={tone}>Notice</InlineNotice></PreviewRow>)}
    <PreviewRow label="Inline notice · action below"><InlineNotice tone="warning" action={<Button variant="tonal">Action</Button>}>Notice</InlineNotice></PreviewRow>
    <PreviewRow label="Inline notice · action at end"><InlineNotice tone="warning" actionPlacement="end" action={<Button variant="plain">Action</Button>}>Notice</InlineNotice></PreviewRow>
    <PreviewRow label="Spinner"><Spinner size={20} label="Loading" /></PreviewRow>
    <PreviewRow label="Progress bar" target="[role='progressbar'] > div"><ProgressBar label="Progress" value={60} /></PreviewRow>
    <PreviewRow label="Progress bar · indeterminate" target="[role='progressbar'] > div"><ProgressBar label="Loading" isIndeterminate /></PreviewRow>
    {(['small', 'large'] as const).map(size => <Dialog key={size} isOpen={dialog === size}
      onOpenChange={open => { if (!open) setDialog(null); }} size={size} title="Dialog">
      Height: content · Width: up to {size === 'large' ? 720 : 400}px · Corner radius: 24px · Padding: 24px
    </Dialog>)}
    <ConfirmationDialog isOpen={dialog === 'confirmation'} onOpenChange={open => { if (!open) setDialog(null); }}
      title="Confirmation" confirmLabel="Confirm" onConfirm={() => {}}>
      Height: content · Width: up to 400px · Corner radius: 24px · Padding: 24px
    </ConfirmationDialog>
  </div>;
}

function PreviewRow({ children, label, target, values }: { children: ReactNode; label: string; target?: string; values?: string }) {
  const sample = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState('');

  useEffect(() => {
    const root = sample.current;
    if (!root || values) return;
    let element: Element | null = null;
    const measure = () => {
      if (!element) return;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      // SVG dimensions stay stable while the spinner rotates.
      const height = element instanceof SVGElement ? parseFloat(style.height) : rect.height;
      const width = element instanceof SVGElement ? parseFloat(style.width) : rect.width;
      setDimensions(`Height: ${Number(height.toFixed(2))}px · Width: ${Number(width.toFixed(2))}px · Corner radius: ${style.borderRadius} · Padding: ${style.padding}`);
    };
    const observer = new ResizeObserver(measure);
    const findControl = () => {
      const next = target ? root.querySelector(target) : root.firstElementChild;
      if (next === element) return;
      observer.disconnect();
      element = next;
      if (element) { observer.observe(element); measure(); }
    };
    // React Aria collection items can appear after the preview row mounts.
    const mutations = new MutationObserver(findControl);
    mutations.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['role'] });
    findControl();
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, [target, values]);

  return <div className={styles.row}>
    <div ref={sample} className={styles.sample}>{children}</div>
    <div>
      <p className={styles.label}>{label}</p>
      <p className={styles.values}>{values ?? dimensions}</p>
    </div>
  </div>;
}

function sampleClass(id: string, moduleId: string, day: string, startHour: number, endHour: number, type: string, location: string, group = ''): SessionDraft {
  return { id, moduleId, day, start: startHour * 60, end: endHour * 60, location, type, group };
}
