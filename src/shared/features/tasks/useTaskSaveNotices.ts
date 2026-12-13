// Task and event save confirmations: receipts recovered on start, the saved notice, and acknowledging receipts once shown.
import { useEffect, useRef, useState } from 'react';
import type { EntryKind, SavedEntry } from './taskActions';

// A save still to be acknowledged: the kind says which repository holds its receipt.
type Confirmation = { kind: EntryKind; requestId: string };
const keyOf = ({ kind, requestId }: Confirmation) => `${kind} ${requestId}`;

export function useTaskSaveNotices(formOpen: boolean) {
  const [saved, setSaved] = useState<EntryKind | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [confirmations, setConfirmations] = useState<readonly Confirmation[]>([]);
  // Confirmations already being acknowledged, so a re-render doesn't send them again.
  const inFlight = useRef(new Set<string>());
  const confirm = (added: readonly Confirmation[]) => setConfirmations(current =>
    [...new Map([...current, ...added].map(confirmation => [keyOf(confirmation), confirmation])).values()]);

  useEffect(() => {
    let active = true;
    void loadRepositories().then(async repositories => {
      const pending = (await Promise.all((['task', 'event'] as const).map(async kind =>
        (await repositories[kind].unconfirmedSaves()).map(({ requestId }) => ({ kind, requestId }))))).flat();
      if (active && pending.length) {
        setRecovered(true);
        confirm(pending);
      }
    }).catch(() => { if (active) setRecoveryFailed(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const batch = confirmations.filter(confirmation => !inFlight.current.has(keyOf(confirmation)));
    if (formOpen || !batch.length) return;
    batch.forEach(confirmation => inFlight.current.add(keyOf(confirmation)));
    // Acknowledge only after the save confirmation has rendered. A failed acknowledgement
    // leaves the receipt available on restart and never changes pending upload work.
    void loadRepositories().then(async repositories => {
      await Promise.all(batch.map(({ kind, requestId }) => repositories[kind].confirmSave(requestId)));
      const done = new Set(batch.map(keyOf));
      setConfirmations(current => current.filter(confirmation => !done.has(keyOf(confirmation))));
    }).catch(() => {}).finally(() => { batch.forEach(confirmation => inFlight.current.delete(keyOf(confirmation))); });
  }, [formOpen, confirmations]);

  const entrySaved = ({ kind, record }: SavedEntry) => {
    setSaved(kind);
    setRecoveryFailed(false);
    confirm([{ kind, requestId: `create:${record.id}` }]);
  };
  return { saved, recovered, recoveryFailed, entrySaved, clearSaved: () => setSaved(null) };
}

async function loadRepositories() {
  const [{ taskRepository }, { eventRepository }] = await Promise.all([import('./data-access/taskStore'), import('../events/data-access/eventStore')]);
  return { task: taskRepository, event: eventRepository };
}
