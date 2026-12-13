// A compact, keyboard-accessible selector for the three narrow calendar views.
import { Select, SelectValue, VisuallyHidden, Button, Popover, ListBox, ListBoxItem } from 'react-aria-components';
import { Calendar, Check } from '@keyline-icons/react';
import { calendarLayouts, calendarLayoutLabels, type CalendarLayout } from '../calendarLayout';
import styles from './CalendarMonth.module.css';

export function CalendarViewSelect({ layout, onChange }: { layout: CalendarLayout; onChange(layout: CalendarLayout): void }) {
  return <Select aria-label="Calendar view" selectedKey={layout}
    onSelectionChange={key => { if (calendarLayouts.includes(key as CalendarLayout)) onChange(key as CalendarLayout); }}>
    <Button className={styles.viewTrigger} aria-label={`Calendar view: ${calendarLayoutLabels[layout]}`}>
      <Calendar size={20} aria-hidden="true" />
      <VisuallyHidden><SelectValue /></VisuallyHidden>
    </Button>
    <Popover className={styles.viewPopover} placement="bottom end">
      <ListBox className={styles.viewOptions} aria-label="Calendar view">
        {calendarLayouts.map(value => <ListBoxItem key={value} id={value} textValue={calendarLayoutLabels[value]} className={styles.viewOption}>
          {({ isSelected }) => <><span>{calendarLayoutLabels[value]}</span>{isSelected && <Check size={16} aria-hidden="true" />}</>}
        </ListBoxItem>)}
      </ListBox>
    </Popover>
  </Select>;
}
