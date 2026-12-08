// Add task save confirmations: receipts recovered on start, the saved notice, and acknowledging receipts once shown.
import { useEffect, useRef, useState } from 'react';
import type { TaskRecord } from './domain/task';

export function useTaskSaveNotices(formOpen: boolean) {
  const [saved, setSaved] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [confirmations, setConfirmations] = useState<readonly string[]>([]);
  // Confirmations already being acknowledged, so a re-render doesn't send them again.
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    void import('./data-access/taskStore').then(async ({ taskRepository }) => {
      const pending = await taskRepository.unconfirmedSaves();
      if (active && pending.length) {
        setRecovered(true);
        setConfirmations(ids => [...new Set([...ids, ...pending.map(save => save.requestId)])]);
      }
    }).catch(() => { if (active) setRecoveryFailed(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const batch = confirmations.filter(id => !inFlight.current.has(id));
    if (formOpen || !batch.length) return;
    batch.forEach(id => inFlight.current.add(id));
    // Acknowledge only after the save confirmation has rendered. A failed acknowledgement
    // leaves the receipt available on restart and never changes pending upload work.
    void import('./data-access/taskStore').then(async ({ taskRepository }) => {
      await Promise.all(batch.map(id => taskRepository.confirmSave(id)));
      setConfirmations(ids => ids.filter(id => !batch.includes(id)));
    }).catch(() => {}).finally(() => { batch.forEach(id => inFlight.current.delete(id)); });
  }, [formOpen, confirmations]);

  const taskSaved = (task: TaskRecord) => {
    setSaved(true);
    setRecoveryFailed(false);
    setConfirmations(ids => [...new Set([...ids, `create:${task.id}`])]);
  };
  return { saved, recovered, recoveryFailed, taskSaved, clearSaved: () => setSaved(false) };
}
