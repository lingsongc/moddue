// The content link record schema, matching docs/schemas: a connection from one record to another that copies and owns
// nothing. Moddue writes links from a task, event or note to a file.
import * as v from 'valibot';
import { nonBlank } from '../../tasks/domain/task';

const end = v.strictObject({ type: v.picklist(['module', 'task', 'event', 'note', 'attachment'], 'Invalid link end'), id: nonBlank('Invalid record ID') });

export const contentLinkRecordSchema = v.strictObject({
  schemaVersion: v.literal(1, 'Unsupported record version'),
  id: nonBlank('Invalid record ID'),
  appDataId: nonBlank('Invalid dataset ID'),
  source: end,
  target: end,
}, 'Invalid link');

export type ContentLinkRecord = v.InferOutput<typeof contentLinkRecordSchema>;
/** The task, event or note a file is linked to. */
export type LinkSource = { type: 'task' | 'event' | 'note'; id: string };
