// One writer at a time per stored file on this device: on-demand downloads, background downloads for offline use and
// cache clearing each take the file's lock, so their reads and writes of the same contents never interleave.
const queues = new Map<string, Promise<unknown>>();

export function withContentLock<T>(contentRef: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(contentRef) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  const settled = next.catch(() => {});
  queues.set(contentRef, settled);
  void settled.then(() => { if (queues.get(contentRef) === settled) queues.delete(contentRef); });
  return next;
}
