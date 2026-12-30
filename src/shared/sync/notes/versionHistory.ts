// Which of a note's saved versions its history lists. It depends only on the versions and the time, so every device lists
// the same ones.
import type { VersionReason } from './noteVersionFile';

export type HistoryEntry = { versionId: string; savedAt: number; reason: VersionReason; contentVersion: number };

const hourMs = 3_600_000;
const keptMs = 30 * 24 * hourMs;

export const isExpired = (savedAt: number, now: number) => now - savedAt > keptMs;

/** Versions from the last 30 days, newest first: the last ordinary one of each hour, and every one saved before a risky change. */
export function versionHistory<Entry extends HistoryEntry>(rows: readonly Entry[], now: number): Entry[] {
  const hours = new Set<number>();
  return rows.filter(row => !isExpired(row.savedAt, now))
    .sort((a, b) => b.savedAt - a.savedAt || (a.versionId < b.versionId ? 1 : -1))
    .filter(({ savedAt, reason }) => {
      if (reason !== 'edit') return true;
      // A clock that ran ahead gives a time in the future, which counts as now.
      const hour = Math.floor(Math.min(savedAt, now) / hourMs);
      return !hours.has(hour) && hours.add(hour);
    });
}
