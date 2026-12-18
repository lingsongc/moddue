// Live transfer progress shared with the file rows: how far each upload or download has got, whether transfers are
// waiting for Wi‑Fi, and which available-offline files couldn't download for lack of space or because every Drive copy had
// the wrong bytes. Held in memory only, so a bad copy is tried again after a restart; what
// must survive a restart is kept in the database.
export type Transfer = { direction: 'up' | 'down'; fraction: number };
export interface TransferProgress {
  set(contentRef: string, transfer: Transfer | null): void;
  get(contentRef: string): Transfer | null;
  setWaitingForWifi(waiting: boolean): void;
  waitingForWifi(): boolean;
  setNoSpace(contentRef: string, full: boolean): void;
  noSpace(contentRef: string): boolean;
  setBadDownload(contentRef: string, bad: boolean): void;
  badDownload(contentRef: string): boolean;
  subscribe(listener: () => void): () => void;
}

export function createTransferProgress(): TransferProgress {
  const transfers = new Map<string, Transfer>();
  const listeners = new Set<() => void>();
  let waiting = false;
  const full = new Set<string>();
  const bad = new Set<string>();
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
    setNoSpace(contentRef, isFull) {
      if (isFull === full.has(contentRef)) return;
      if (isFull) full.add(contentRef);
      else full.delete(contentRef);
      changed();
    },
    noSpace: contentRef => full.has(contentRef),
    setBadDownload(contentRef, isBad) {
      if (isBad === bad.has(contentRef)) return;
      if (isBad) bad.add(contentRef);
      else bad.delete(contentRef);
      changed();
    },
    badDownload: contentRef => bad.has(contentRef),
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
