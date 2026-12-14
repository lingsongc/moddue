// Review of a task's or event's conflicting changes: each device's version as a column to choose from, with the one shown
// now marked.
import { useState } from 'react';
import { Label, Radio, RadioGroup } from 'react-aria-components';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { StatusBadge } from '../../../components/StatusBadge/StatusBadge';
import { formatShortMonth } from '../../../time/shortMonths';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import type { EditableEntry } from '../../tasks/taskActions';
import type { ViewTaskActions } from '../../tasks/useTaskActions';
import { useEntryDetails } from '../../tasks/useTaskList';
import { conflictVersions } from '../conflicts';
import styles from './ReviewChanges.module.css';

type ReviewChangesProps = {
  actions: Pick<ViewTaskActions, 'busy' | 'failure' | 'resolve' | 'cancelReview'>;
  /** The version being reviewed; changes that arrive later stay unresolved. */
  entry: EditableEntry;
  modules: ModuleRecord[];
  now: Date;
  presentation: Presentation;
};

export function ReviewChanges({ actions: { busy, failure, resolve, cancelReview }, entry, modules, now, presentation }: ReviewChangesProps) {
  const academicText = useAcademicTerminology();
  const { kind, item } = entry;
  const { query } = useEntryDetails({ kind, id: item.record.id });
  const isDeleted = query.status === 'loaded' && (query.value?.deleted ?? true);
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const changedFormat = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const versions = conflictVersions(entry, { modules, now, timeZone, moduleTerm: academicText('Module') });
  const [chosen, setChosen] = useState<number | null>(null);
  const selected = chosen ?? versions.findIndex(version => version.isCurrent);

  return <DialogOrSheet presentation={presentation} title="Review changes" size="large" showCloseButton={false} isOpen
    onOpenChange={open => { if (!open) cancelReview(); }}
    footer={<>
      <Button variant="plain" onPress={cancelReview}>Cancel</Button>
      <Button isPending={busy} isDisabled={isDeleted} onPress={() => { void resolve(versions[selected].fields); }}>Confirm</Button>
    </>}>
    <div className={styles.review}>
      {isDeleted ? <InlineNotice tone="info" announcement="polite">{`This ${kind} was deleted.`}</InlineNotice>
        : <RadioGroup className={styles.group} isDisabled={busy} orientation="horizontal" value={String(selected)} onChange={value => setChosen(Number(value))}>
          <Label>{`Choose which version of this ${kind} to keep.`}</Label>
          <div className={styles.versions}>
            {versions.map(({ name, changedAt, isCurrent, isDisabled, values }, index) => <Radio key={index} value={String(index)} isDisabled={isDisabled}
              onFocus={event => event.target.closest('label')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
              className={styles.version} style={{ gridRow: `span ${values.length + 1}` }}>
              <span className={styles.heading}>
                <span className={styles.name}>{name}</span>
                {isCurrent && <StatusBadge tone="info">Current</StatusBadge>}
                <span className={styles.changed}>{changedAt ? `Changed ${formatShortMonth(changedFormat, changedAt)}` : 'From more than one device'}</span>
              </span>
              {values.map(({ label, text }) => <span key={label} className={styles.field}>
                <span className={styles.label}>{label}</span> <span className={styles.value}>{text}</span>
              </span>)}
            </Radio>)}
          </div>
        </RadioGroup>}
      {failure && !isDeleted && <InlineNotice tone="error" announcement="assertive">Couldn’t save your choice on this device. Try again.</InlineNotice>}
    </div>
  </DialogOrSheet>;
}
