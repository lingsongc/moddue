// One view's task and event actions and their current state. Outcomes let the view move focus, and stop once it has gone.
// A deletion's toast keeps working after that, so Restore is available from any page.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { eventRepository } from '../events/data-access/eventStore';
import { taskRepository } from '../tasks/data-access/taskStore';
import { showDeletedToast } from './entryToasts';
import { createTaskActions, type TaskActions, type TaskActionsState, type TaskOutcome } from './taskActions';

export type ViewTaskActions = TaskActions & TaskActionsState;

export function useTaskActions(onOutcome: (outcome: TaskOutcome) => void): ViewTaskActions {
  const handler = useRef<((outcome: TaskOutcome) => void) | null>(null);
  useEffect(() => {
    handler.current = onOutcome;
    return () => { handler.current = null; };
  });
  const [actions] = useState(() => {
    const created = createTaskActions({ task: taskRepository, event: eventRepository }, outcome => {
      if (outcome.kind === 'deleted') showDeletedToast(created, outcome.entry);
      handler.current?.(outcome);
    });
    return created;
  });
  const state = useSyncExternalStore(actions.subscribe, actions.getState, actions.getState);
  return { ...actions, ...state };
}
