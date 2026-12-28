// Temporary preview of the shared components with their measured sizes.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Book, Calendar, CalendarClock, Home, LogOut, Notebook, Plus, RefreshCw, SunMoon } from '@keyline-icons/react';
import { Calendar as CalendarFill, Home as HomeFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../shared/components/Button/Button';
import { TextField } from '../../../shared/components/Fields/TextField';
import { SearchBar } from '../../../shared/components/Fields/SearchBar';
import { Selector } from '../../../shared/components/Fields/Selector';
import { DatePicker } from '../../../shared/components/Fields/DatePicker';
import { DateRangePicker } from '../../../shared/components/Fields/DateRangePicker';
import { TimePicker } from '../../../shared/components/Fields/TimePicker';
import { FieldPair } from '../../../shared/components/Fields/FieldPair';
import { Checkbox } from '../../../shared/components/Checkbox/Checkbox';
import { Switch } from '../../../shared/components/Switch/Switch';
import { RadioGroup } from '../../../shared/components/RadioGroup/RadioGroup';
import { Tooltip } from '../../../shared/components/Tooltip/Tooltip';
import { Toolbar, ToolbarToggle } from '../../../shared/components/Toolbar/Toolbar';
import { Tabs } from '../../../shared/components/Tabs/Tabs';
import { ActionMenu } from '../../../shared/components/ActionMenu/ActionMenu';
import { FeatureTiles } from '../../../shared/components/FeatureTile/FeatureTile';
import { ListGroup, ListRow } from '../../../shared/components/ListRow/ListRow';
import { BottomSheet } from '../../../shared/components/BottomSheet/BottomSheet';
import { Dialog, ConfirmationDialog } from '../../../shared/components/Dialog/Dialog';
import { StatusBadge, type StatusTone } from '../../../shared/components/StatusBadge/StatusBadge';
import { FilterChips } from '../../../shared/components/FilterChips/FilterChips';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { showToast, type ToastPosition } from '../../../shared/components/Toast/toastQueue';
import { Spinner } from '../../../shared/components/Loading/Spinner';
import { ProgressBar } from '../../../shared/components/Loading/ProgressBar';
import { moduleColours } from '../../../shared/features/timetable/timetableDraft';
import { FeaturePreview } from './FeaturePreview';
import { PreviewRow } from './PreviewRow';
import styles from './ComponentPreview.module.css';
import { useAcademicTerminology } from '../../../shared/features/handbooks/academicTerminology';

const toastPositions: ToastPosition[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const tones: StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];
export function ComponentPreview() {
  const academicText = useAcademicTerminology();
  const [dialog, setDialog] = useState<'small' | 'large' | 'confirmation' | 'sheet' | null>(null);
  const [time, setTime] = useState<TimeValue | null>(null);
  const [sortReversed, setSortReversed] = useState(false);

  return <div className={styles.preview}>
    {(['primary', 'tonal', 'plain', 'outline', 'text'] as const).map(variant =>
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
    <PreviewRow flush label="Text field" target="input"><TextField label="Text Field" placeholder="Placeholder" /></PreviewRow>
    <PreviewRow flush label="Text field · multiline" target="textarea"><TextField label="Multiline Field" placeholder="Placeholder" multiline /></PreviewRow>
    <PreviewRow flush label="Search bar" target="div:has(> input[type='search'])"><SearchBar placeholder="Search files" /></PreviewRow>
    <PreviewRow flush label="Search bar · populated" target="div:has(> input[type='search'])"><SearchBar placeholder="Search modules" defaultValue="CS2040S" /></PreviewRow>
    <PreviewRow flush label="Selector" target="button"><Selector label="Selector" defaultSelectedKey="one"
      options={[{ id: 'one', label: 'Option One' }, { id: 'two', label: 'Option Two' }]} /></PreviewRow>
    <PreviewRow flush label="Date picker" target="[role='group']"><DatePicker label="Date Picker" /></PreviewRow>
    <PreviewRow flush label="Date range picker" target="[role='group']"><DateRangePicker label="Date Range" /></PreviewRow>
    <PreviewRow flush label="Time picker" target="[role='group']"><TimePicker label="Time Picker" value={time} onChange={setTime} /></PreviewRow>
    <PreviewRow flush label="Field pair" target="[data-kind]"><FieldPair kind="compact">
      <TextField label="First" placeholder="Placeholder" /><TextField label="Second" placeholder="Placeholder" />
    </FieldPair></PreviewRow>
    <PreviewRow label="Checkbox" target="[aria-hidden='true'] > span"><Checkbox defaultSelected>Checkbox</Checkbox></PreviewRow>
    <PreviewRow label="Switch" target="[aria-hidden='true'] > span"><Switch defaultSelected>Switch</Switch></PreviewRow>
    <PreviewRow label="Radio group" target="label [aria-hidden='true'] > span"><RadioGroup label="Radio Group"
      defaultValue="one" orientation="horizontal" options={[{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }]} /></PreviewRow>
    <PreviewRow label="Tabs" target="[role='tablist']"><Tabs aria-label="Tabs" items={[
      { id: 'one', label: 'First', tone: 'error', children: null }, { id: 'two', label: 'Second', tone: 'info', children: null },
      { id: 'three', label: 'Third', tone: 'success', children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Toolbar" target="[role='toolbar']"><Toolbar label="Example toolbar">
      <ToolbarToggle label="Home view" icon={<Home />} />
      <ToolbarToggle label="Calendar view" icon={<Calendar />} />
    </Toolbar></PreviewRow>
    <PreviewRow label="Tabs · small" target="[role='tablist']"><Tabs size="small" aria-label="Small tabs" items={[
      { id: 'one', label: 'First', children: null }, { id: 'two', label: 'Second', children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Tabs · equal width" target="[role='tablist']"><Tabs aria-label="Equal tabs" equalWidth items={[
      { id: 'one', label: 'All', children: null }, { id: 'two', label: 'Pending', children: null }, { id: 'three', label: 'Done', children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Icon tabs" target="[role='tablist']"><Tabs iconOnly aria-label="Icon tabs" items={[
      { id: 'home', label: 'Home view', icon: <Home size={20} />, selectedIcon: <HomeFill size={20} />, children: null },
      { id: 'calendar', label: 'Calendar view', icon: <Calendar size={20} />, selectedIcon: <CalendarFill size={20} />, children: null },
      { id: 'notes', label: 'Notes view', icon: <Notebook size={20} />, selectedIcon: <NotebookFill size={20} />, children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Icon tabs · small" target="[role='tablist']"><Tabs iconOnly size="small" aria-label="Small icon tabs" items={[
      { id: 'home', label: 'Home view', icon: <Home />, selectedIcon: <HomeFill />, children: null },
      { id: 'calendar', label: 'Calendar view', icon: <Calendar />, selectedIcon: <CalendarFill />, children: null },
      { id: 'notes', label: 'Notes view', icon: <Notebook />, selectedIcon: <NotebookFill />, children: null },
    ]} /></PreviewRow>
    <PreviewRow label="Icon button · sort direction" target="button"><Button iconOnly variant="tonal" height={32} iconSize={16} expandTouchTarget
      aria-label={sortReversed ? 'Sort ascending' : 'Sort descending'} icon={sortReversed ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
      onPress={() => setSortReversed(value => !value)} /></PreviewRow>
    <PreviewRow label="Tooltip" target="button"><Tooltip label="Tooltip" detail="Optional details">
      <Button iconOnly variant="tonal" aria-label="Show tooltip" icon={<Plus />} />
    </Tooltip></PreviewRow>
    <PreviewRow label="Action menu" target="button"><ActionMenu triggerLabel="Open action menu" onAction={() => {}}
      items={[{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', isDestructive: true }]} /></PreviewRow>
    {(['small', 'large', 'confirmation'] as const).map(size => <PreviewRow key={size} label={`Dialog · ${size}`}
      values={`Height: content · Width: up to ${size === 'large' ? 720 : 400}px · Corner radius: 24px · Padding: 24px`}>
      <Button variant="tonal" expandTouchTarget onPress={() => setDialog(size)}>
        {size === 'confirmation' ? 'Confirmation dialog' : size === 'small' ? 'Small dialog' : 'Large dialog'}
      </Button>
    </PreviewRow>)}
    <PreviewRow label="Bottom sheet" values="Height: content · Width: full">
      <Button variant="tonal" expandTouchTarget onPress={() => setDialog('sheet')}>Bottom sheet</Button>
    </PreviewRow>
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
    <PreviewRow label={academicText('Module colours')} values="Fill: --module-* · Text: --on-module">
      <div className={styles.swatches}>
        {moduleColours.map(({ id, label }) => <span key={id} className={styles.swatch}
          style={{ background: `var(--module-${id})` }}>{label}</span>)}
      </div>
    </PreviewRow>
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
    <PreviewRow label="Inline notice · with action"><InlineNotice tone="warning" action={<Button variant="text" expandTouchTarget>Action</Button>}>Notice</InlineNotice></PreviewRow>
    <PreviewRow label="Toast · positions" values="Width: up to 400px · Corner radius: 20px · Closes after 6 seconds">
      <div className={styles.buttons}>{toastPositions.map(position => <Button key={position} variant="tonal"
        onPress={() => { showToast({ message: 'Toast message.', tone: 'success' }, { position }); }}>{position.replace('-', ' ').replace(/^./, letter => letter.toUpperCase())}</Button>)}</div>
    </PreviewRow>
    <PreviewRow label="Toast · with action" values="Closes after 10 seconds"><Button variant="tonal"
      onPress={() => { showToast({ message: 'Toast message.', action: { label: 'Action', onPress() {} } }); }}>Show toast</Button></PreviewRow>
    <PreviewRow label="Toast · stays until closed" values="Closes when dismissed"><Button variant="tonal"
      onPress={() => { showToast({ title: 'Title', message: 'Toast message.', tone: 'error' }, { duration: null }); }}>Show toast</Button></PreviewRow>
    <PreviewRow label="Spinner"><Spinner size={20} label="Loading" /></PreviewRow>
    <PreviewRow label="Progress bar" target="[role='progressbar'] > div"><ProgressBar label="Progress" value={60} /></PreviewRow>
    <PreviewRow label="Progress bar · indeterminate" target="[role='progressbar'] > div"><ProgressBar label="Loading" isIndeterminate /></PreviewRow>
    <FeaturePreview />
    {(['small', 'large'] as const).map(size => <Dialog key={size} isOpen={dialog === size}
      onOpenChange={open => { if (!open) setDialog(null); }} size={size} title="Dialog">
      Height: content · Width: up to {size === 'large' ? 720 : 400}px · Corner radius: 24px · Padding: 24px
    </Dialog>)}
    <BottomSheet isOpen={dialog === 'sheet'} onOpenChange={open => { if (!open) setDialog(null); }} title="Bottom sheet"
      footer={<Button onPress={() => setDialog(null)}>Close</Button>}>Used in the app view where the web view uses a dialog.</BottomSheet>
    <ConfirmationDialog isOpen={dialog === 'confirmation'} onOpenChange={open => { if (!open) setDialog(null); }}
      title="Confirmation" confirmLabel="Confirm" onConfirm={() => {}}>
      Height: content · Width: up to 400px · Corner radius: 24px · Padding: 24px
    </ConfirmationDialog>
  </div>;
}
