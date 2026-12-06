// Temporary preview of the shared components with their measured sizes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus } from '@keyline-icons/react';
import type { TimeValue } from 'react-aria-components';
import { Button } from '../../../shared/components/Button/Button';
import { Icon } from '../../../shared/components/Icon';
import { TextField } from '../../../shared/components/Fields/TextField';
import { Selector } from '../../../shared/components/Fields/Selector';
import { DatePicker } from '../../../shared/components/Fields/DatePicker';
import { DateRangePicker } from '../../../shared/components/Fields/DateRangePicker';
import { TimePicker } from '../../../shared/components/Fields/TimePicker';
import { Checkbox } from '../../../shared/components/Checkbox/Checkbox';
import { Switch } from '../../../shared/components/Switch/Switch';
import { RadioGroup } from '../../../shared/components/RadioGroup/RadioGroup';
import { Tabs } from '../../../shared/components/Tabs/Tabs';
import { IconTabSwitch } from '../../../shared/components/IconTabSwitch/IconTabSwitch';
import { ActionMenu } from '../../../shared/components/ActionMenu/ActionMenu';
import { Dialog, ConfirmationDialog } from '../../../shared/components/Dialog/Dialog';
import { StatusBadge, type StatusTone } from '../../../shared/components/StatusBadge/StatusBadge';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { Spinner } from '../../../shared/components/Loading/Spinner';
import { ProgressBar } from '../../../shared/components/Loading/ProgressBar';
import styles from './ComponentPreview.module.css';

const tones: StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];

export function ComponentPreview() {
  const [dialog, setDialog] = useState<'small' | 'large' | 'confirmation' | null>(null);
  const [time, setTime] = useState<TimeValue | null>(null);

  return <div className={styles.preview}>
    {(['primary', 'tonal', 'text', 'outline', 'icon'] as const).map(variant =>
      <PreviewRow key={variant}>
        <Button variant={variant} expandTouchTarget aria-label={variant === 'icon' ? 'Add' : undefined} icon={<Icon icon={Plus} />}>
          {variant === 'icon' ? undefined : 'Button'}
        </Button>
      </PreviewRow>)}
    {(['left', 'center', 'right'] as const).map(textAlign =>
      <PreviewRow key={textAlign}>
        <Button width={240} textAlign={textAlign} iconPosition={textAlign === 'right' ? 'right' : 'left'}
          icon={<Icon icon={Plus} />}>Button</Button>
      </PreviewRow>)}
    <PreviewRow><Icon icon={Plus} aria-label="Plus icon" role="img" /></PreviewRow>
    <PreviewRow target="input"><TextField label="Text Field" placeholder="Placeholder" /></PreviewRow>
    <PreviewRow target="textarea"><TextField label="Multiline Field" placeholder="Placeholder" multiline /></PreviewRow>
    <PreviewRow target="button"><Selector label="Selector" defaultSelectedKey="one"
      options={[{ id: 'one', label: 'Option one' }, { id: 'two', label: 'Option two' }]} /></PreviewRow>
    <PreviewRow target="[role='group']"><DatePicker label="Date Picker" /></PreviewRow>
    <PreviewRow target="[role='group']"><DateRangePicker label="Date Range" /></PreviewRow>
    <PreviewRow target="[role='group']"><TimePicker label="Time Picker" value={time} onChange={setTime} /></PreviewRow>
    <PreviewRow target="[aria-hidden='true'] > span"><Checkbox defaultSelected>Checkbox</Checkbox></PreviewRow>
    <PreviewRow target="[aria-hidden='true'] > span"><Switch defaultSelected>Switch</Switch></PreviewRow>
    <PreviewRow target="label [aria-hidden='true'] > span"><RadioGroup label="Radio Group"
      defaultValue="one" orientation="horizontal" options={[{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }]} /></PreviewRow>
    <PreviewRow target="[role='tab']"><Tabs aria-label="Tabs" items={[
      { id: 'one', label: 'First', tone: 'error', children: null }, { id: 'two', label: 'Second', tone: 'info', children: null },
      { id: 'three', label: 'Third', tone: 'success', children: null },
    ]} /></PreviewRow>
    <PreviewRow target="[role='tablist']"><IconTabSwitch aria-label="Icon tab switch" items={[
      { id: 'home', label: 'Home view', icon: <Icon icon="home" size={20} />, selectedIcon: <Icon icon="home" filled size={20} />, children: null },
      { id: 'calendar', label: 'Calendar view', icon: <Icon icon="calendar" size={20} />, selectedIcon: <Icon icon="calendar" filled size={20} />, children: null },
      { id: 'notes', label: 'Notes view', icon: <Icon icon="notebook" size={20} />, selectedIcon: <Icon icon="notebook" filled size={20} />, children: null },
    ]} /></PreviewRow>
    <PreviewRow target="button"><ActionMenu triggerLabel="Open action menu" onAction={() => {}}
      items={[{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', isDestructive: true }]} /></PreviewRow>
    {(['small', 'large', 'confirmation'] as const).map(size => <PreviewRow key={size}
      values={`Height: content · Width: up to ${size === 'large' ? 720 : 400}px · Corner radius: 24px · Padding: 24px`}>
      <Button variant="tonal" expandTouchTarget onPress={() => setDialog(size)}>
        {size === 'confirmation' ? 'Confirmation dialog' : size === 'small' ? 'Small dialog' : 'Large dialog'}
      </Button>
    </PreviewRow>)}
    {tones.map(tone => <PreviewRow key={`badge-${tone}`}><StatusBadge tone={tone}>Status</StatusBadge></PreviewRow>)}
    {tones.map(tone => <PreviewRow key={`notice-${tone}`}><InlineNotice tone={tone}>Notice</InlineNotice></PreviewRow>)}
    <PreviewRow><Spinner size={20} label="Loading" /></PreviewRow>
    <PreviewRow target="[role='progressbar'] > div"><ProgressBar label="Progress" value={60} /></PreviewRow>
    <PreviewRow target="[role='progressbar'] > div"><ProgressBar label="Loading" isIndeterminate /></PreviewRow>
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

function PreviewRow({ children, target, values }: { children: ReactNode; target?: string; values?: string }) {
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
    <p className={styles.values}>{values ?? dimensions}</p>
  </div>;
}
