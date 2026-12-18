// Live transfer progress shared with the file rows: how far each upload or download has got, and whether uploads are
// waiting for Wi‑Fi. Held in memory only; what must survive a restart is kept in the database.
export type Transfer = { direction: 'up' | 'down'; fraction: number };
export interface TransferProgress {
  set(contentRef: string, transfer: Transfer | null): void;
  get(contentRef: string): Transfer | null;
  setWaitingForWifi(waiting: boolean): void;
  waitingForWifi(): boolean;
  subscribe(listener: () => void): () => void;
}

export function createTransferProgress(): TransferProgress {
  const transfers = new Map<string, Transfer>();
  const listeners = new Set<() => void>();
  let waiting = false;
  const changed = () => { for (const listener of listeners) listener(); };
  return {
    set(contentRef, transfer) {
      if (transfer) transfers.set(contentRef, transfer);
      else if (!transfers.delete(contentRef)) return;
      changed();
    },
    get: contentRef => transfers.get(contentRef) ?? null,
    setWaitingForWifi(next) {
      if (next === waiting) return;
      waiting = next;
      changed();
    },
    waitingForWifi: () => waiting,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
