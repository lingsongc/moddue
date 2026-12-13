// Details for whichever kind of entry is open, for lists that show tasks and events together.
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { EventDetails, EventDetailsBody, EventDetailsFooter } from '../../events/components/EventDetails';
import { TaskDetails, TaskDetailsBody, TaskDetailsFooter } from '../../tasks/components/TaskDetails';
import type { EntryRef } from '../../tasks/taskActions';
import type { DetailsBodyProps, DetailsFooterProps } from './EntryDetailsParts';

type WithEntry<T> = T & { entry: EntryRef };

export function EntryDetails({ entry, ...props }: WithEntry<DetailsFooterProps & Omit<DetailsBodyProps, 'onBack'> & { presentation: Presentation }>) {
  return entry.kind === 'task' ? <TaskDetails {...props} taskId={entry.id} /> : <EventDetails {...props} eventId={entry.id} />;
}

export function EntryDetailsBody({ entry, ...props }: WithEntry<DetailsBodyProps>) {
  return entry.kind === 'task' ? <TaskDetailsBody {...props} taskId={entry.id} /> : <EventDetailsBody {...props} eventId={entry.id} />;
}

export function EntryDetailsFooter({ entry, ...props }: WithEntry<DetailsFooterProps>) {
  return entry.kind === 'task' ? <TaskDetailsFooter {...props} taskId={entry.id} /> : <EventDetailsFooter {...props} eventId={entry.id} />;
}
