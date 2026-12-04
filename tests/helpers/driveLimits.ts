import type { SnapshotLimits } from '../../src/sync/drive/taskSnapshot';

// Controlled fixtures only; release admission limits remain an open decision.
export const harnessSnapshotLimits: SnapshotLimits = {
  nativeBytes: 1024 * 1024, envelopeBytes: 2 * 1024 * 1024, projectedBytes: 256 * 1024,
};
