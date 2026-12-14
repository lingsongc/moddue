// Event action menu for rows and cards. An event's status follows its dates, so there are no status actions.
import { entryMenu } from '../../entries/conflicts';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';

export type EventAction = 'edit' | 'delete' | 'review';
export const eventActions = [{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', isDestructive: true }];

export function EventActionMenu({ title, onAction, isDisabled = false, hasConflicts }: { title: string; onAction(action: EventAction): void; isDisabled?: boolean; hasConflicts?: boolean }) {
  return <ActionMenu {...entryMenu(title, eventActions, hasConflicts)} triggerStyle="plain" triggerSize="compact" isDisabled={isDisabled}
    onAction={id => onAction(id as EventAction)} />;
}
