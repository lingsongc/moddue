// Interim size limits for synced task files; the release limits are still an open decision.
import type { SnapshotLimits } from './taskSnapshot';

export const interimSnapshotLimits: SnapshotLimits = {
  nativeBytes: 1024 * 1024, envelopeBytes: 2 * 1024 * 1024, projectedBytes: 256 * 1024,
};
