// The images of the pictures on a PDF. Each is a file of its own that stays where the PDF is.
import type { SqlExecutor } from '../../../data/sqlite/sqlTypes';
import type { RecordScope } from '../../../sync/localRecords';
import type { RecordDocumentStore } from '../../../sync/recordDocumentStore';
import { patchPlace, type NotePlace } from '../../notes/data-access/noteRepository';

/** The IDs of the images; deleted pictures count only when asked for, because they can still be restored. */
export async function pictureImages(executor: SqlExecutor, scope: RecordScope, attachmentId: string, options: { withDeleted?: boolean } = {}): Promise<string[]> {
  const rows = await executor.query(`SELECT DISTINCT json_extract(record_json, '$.imageId') AS image_id FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='annotation' AND parent_id=?${options.withDeleted ? '' : ' AND deleted=0'}
      AND json_extract(record_json, '$.imageId') IS NOT NULL`, [scope.appDataId, scope.generation, attachmentId]);
  return rows.map(row => String(row.image_id));
}

/** Moves a PDF's images where it now is, in the caller's transaction, which has checked the place. */
export async function movePicturesIn(tx: SqlExecutor, store: RecordDocumentStore, scope: RecordScope, attachmentId: string, place: NotePlace): Promise<void> {
  for (const imageId of await pictureImages(tx, scope, attachmentId, { withDeleted: true })) await patchPlace(tx, store, 'attachment', imageId, place);
}
