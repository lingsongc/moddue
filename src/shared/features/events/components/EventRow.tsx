// Event row with its dates, automatic status and actions.
import { EntryRow } from '../../entries/components/EntryRow/EntryRow';
import type { EventRecord } from '../domain/event';
import { EventActionMenu, type EventAction } from './EventActionMenu';
import { EventBadge } from './EventBadge';

type EventRowProps = {
  event: EventRecord;
  moduleLabel: string;
  moduleColour: string | null;
  now: Date;
  onAction(action: EventAction): void;
  onOpen?(): void;
  hasConflicts?: boolean;
};

export function EventRow({ event, moduleLabel, now, onAction, hasConflicts, ...layout }: EventRowProps) {
  return <EntryRow {...layout} title={event.title} meta={`${moduleLabel} · Event`}
    badge={<EventBadge when={event.when} now={now} format="row" />}
    menu={<EventActionMenu title={event.title} onAction={onAction} hasConflicts={hasConflicts} />} />;
}
