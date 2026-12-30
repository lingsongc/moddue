// Tells whether a PDF's annotations changed since a copy was made: the same for the same annotations on every device.
import { canonicalJson, sha256Hex } from '../../sync/encoding';
import type { AnnotationRecord } from './domain/annotation';

/** Null without any annotations. */
export async function annotationsFingerprint(records: readonly AnnotationRecord[]): Promise<string | null> {
  if (records.length === 0) return null;
  const shown = records.map(({ appDataId: _, ...record }) => record).sort((a, b) => a.id < b.id ? -1 : 1);
  return sha256Hex(canonicalJson(shown));
}
