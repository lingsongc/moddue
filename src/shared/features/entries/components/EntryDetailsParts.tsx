// What task and event details share: loading, unavailable and failed states, focus after a save, what follows the
// labelled values (such as the Files section), and the footer actions.
import { useEffect, useRef, type ReactNode } from 'react';
import { Bin } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { LocalQuery } from '../../../data/localQueries';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import type { EditableEntry, EntryKind } from '../taskActions';
import type { TaskAction } from '../../tasks/components/TaskActionMenu';
import styles from './EntryDetails.module.css';

export type DetailsFooterProps = {
  busy: boolean;
  onClose(): void;
  onAction(entry: EditableEntry, action: TaskAction): void;
};
export type DetailsBodyProps = {
  modules: ModuleRecord[];
  presentation: Presentation;
  busy: boolean;
  failure: { retry(): void } | null;
  onBack?(): void;
  onAction(entry: EditableEntry, action: TaskAction): void;
};
type DetailsFrameProps<T> = Pick<DetailsBodyProps, 'busy' | 'failure' | 'onBack'> & {
  kind: EntryKind;
  details: { query: LocalQuery<T | null>; retry(): void };
  onReview(live: T): void;
  /** The labelled values, as dt and dd pairs. */
  children(live: T): ReactNode;
  /** What follows the labelled values. */
  after?(live: T): ReactNode;
};

export function DetailsFrame<T extends { deleted: boolean; conflicts?: object }>({ kind, details: { query, retry }, busy, failure, onBack, onReview, children, after }: DetailsFrameProps<T>) {
  const content = useRef<HTMLDivElement>(null);
  const wasBusy = useRef(false);
  // Disabling actions during a save can leave focus on the document body.
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) content.current?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const live = liveItem(query);
  const deleted = query.status === 'loaded' && query.value?.deleted;

  return <>
    {onBack && <Button variant="plain" onPress={onBack}>Back to day</Button>}
    {query.status === 'loading' && <p role="status">Loading {kind}…</p>}
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="text" expandTouchTarget onPress={retry}>Retry</Button>}>Couldn’t load this {kind} on this device.</InlineNotice>}
    {query.status === 'loaded' && !live && <InlineNotice tone="info" announcement="polite">{`This ${kind} ${deleted ? 'was deleted' : 'is no longer available'}.`}</InlineNotice>}
    {live && <div ref={content} className={styles.details} tabIndex={-1} aria-busy={busy}>
      {live.conflicts && <InlineNotice tone="warning" action={<Button variant="text" expandTouchTarget isDisabled={busy}
        onPress={() => onReview(live)}>Review</Button>}>Changed on two devices.</InlineNotice>}
      <dl className={styles.fields}>{children(live)}</dl>
      {after?.(live)}
    </div>}
    {failure && <InlineNotice tone="error" announcement="assertive" action={<Button variant="text" expandTouchTarget onPress={failure.retry} isDisabled={busy}>Retry</Button>}>{`Couldn’t save this ${kind}. Your saved data is kept.`}</InlineNotice>}
  </>;
}

export function DetailsDescription({ text }: { text: string | null | undefined }) {
  return text ? <div><dt>Description</dt><dd className={styles.description}>{text}</dd></div> : null;
}

export function DetailsFooter({ entry, busy, onClose, onAction }: DetailsFooterProps & { entry: EditableEntry | null }) {
  return <div className={styles.footer}>
    {entry && <Button variant="plain" color="var(--error)" icon={<Bin />} isDisabled={busy}
      onPress={() => onAction(entry, 'delete')}>Delete</Button>}
    <div className={styles.footerEnd}>
      {entry && <Button variant="plain" isDisabled={busy} onPress={() => onAction(entry, 'edit')}>Edit</Button>}
      <Button onPress={onClose}>Close</Button>
    </div>
  </div>;
}

/** The loaded record, unless it has been deleted. */
export function liveItem<T extends { deleted: boolean }>(query: LocalQuery<T | null>): T | null {
  return query.status === 'loaded' && query.value && !query.value.deleted ? query.value : null;
}
