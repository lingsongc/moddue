// A setting's row: its label and current choice, opening a dialog or sheet of the choices that closes once one is picked.
import { useState, type ReactNode } from 'react';
import { X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { ListRow } from '../../../components/ListRow/ListRow';
import { RadioGroup } from '../../../components/RadioGroup/RadioGroup';

export function ChoiceRow<T extends string>({ icon, label, options, value, onChange, presentation }: {
  icon: ReactNode;
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  presentation: Presentation;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <ListRow icon={icon} label={label} value={options.find(option => option.value === value)?.label} opens onPress={() => setOpen(true)} />
    <DialogOrSheet presentation={presentation} isOpen={open} onOpenChange={setOpen} title={label}
      headerActions={<Button variant="plain" iconOnly icon={<X size={16} />} aria-label="Close" expandTouchTarget onPress={() => setOpen(false)} />}>
      {/* Picking the current choice changes nothing, so its click, Space or Enter closes the sheet here instead of through onChange. */}
      <div onClickCapture={event => { if (event.target instanceof Element && event.target.closest('label')) setOpen(false); }}
        onKeyDownCapture={event => {
          if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLInputElement && event.target.checked) setOpen(false);
        }}>
        <RadioGroup label={label} isLabelHidden options={options} value={value} isRequired={false} onChange={chosen => {
          const choice = options.find(option => option.value === chosen);
          if (choice) onChange(choice.value);
          setOpen(false);
        }} />
      </div>
    </DialogOrSheet>
  </>;
}
