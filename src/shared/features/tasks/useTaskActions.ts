// One view's task and event actions and their current state. Outcomes let the view move focus, and stop once it has gone.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { eventRepository } from '../events/data-access/eventStore';
import { taskRepository } from './data-access/taskStore';
import { createTaskActions, type TaskActions, type TaskActionsState, type TaskOutcome } from './taskActions';

export type ViewTaskActions = TaskActions & TaskActionsState;

export function useTaskActions(onOutcome: (outcome: TaskOutcome) => void): ViewTaskActions {
  const handler = useRef<((outcome: TaskOutcome) => void) | null>(null);
  useEffect(() => {
    handler.current = onOutcome;
    return () => { handler.current = null; };
  });
  const [actions] = useState(() => createTaskActions({ task: taskRepository, event: eventRepository }, outcome => handler.current?.(outcome)));
  const state = useSyncExternalStore(actions.subscribe, actions.getState, actions.getState);
  return { ...actions, ...state };
}
