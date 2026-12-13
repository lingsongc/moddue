// Event action menu for rows and cards. An event's status follows its dates, so there are no status actions.
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';

export type EventAction = 'edit' | 'delete';
export const eventActions = [{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', isDestructive: true }];

export function EventActionMenu({ title, onAction, isDisabled = false }: { title: string; onAction(action: EventAction): void; isDisabled?: boolean }) {
  return <ActionMenu triggerLabel={`Actions for ${title}`} triggerStyle="plain" triggerSize="compact" isDisabled={isDisabled}
    items={eventActions} onAction={id => onAction(id as EventAction)} />;
}
