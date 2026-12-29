// One writer at a time per stored file on this device, across every open tab: on-demand downloads, background downloads for
// offline use and cache clearing each take the file's lock, so their reads and writes of the same contents never interleave.
export function withContentLock<T>(contentRef: string, work: () => Promise<T>): Promise<T> {
  return navigator.locks.request(`moddue-content:${contentRef}`, work) as Promise<T>;
}
