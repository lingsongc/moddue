# Sync contracts

How synced data is identified, stored and sent. Automerge merges structured records, SQLite stores them on the device, and Google Drive optionally carries them between devices. What should happen in a conflict, deletion, restore or account change is decided in [CONFLICT.md](../CONFLICT.md); this document covers the mechanics. Why these technologies were chosen is in [ADL-009](../ADL.md#adl-009). Terms such as causal history, tombstone and generation are explained at the top of CONFLICT.md. The Drive sync is described in the [record transport contract](drive-transport.md).

## 1. Identities

| Identity | What it means |
|---|---|
| `appDataId` | The ID of one dataset (a whole workspace). Each Google account has one active cloud dataset. |
| `generation` | A number that goes up when a cloud dataset is wholly replaced. Documents from an old generation are never merged into the active one automatically. |
| Record identity | `(appDataId, generation, entityType, entityId)`. Every Automerge document and query row is scoped by it. Names never decide identity. |
| Automerge actor | Automerge's own ID for whoever is writing. It is not a Google account or device ID, and two writers must never share one at the same time. |
| Local request ID | A stable ID for one user action and its save receipt, so a retry is recognised. It doesn't replace Automerge's own change IDs. |
| Google account | The account's stable ID (`sub`). Credentials, workspaces, pending uploads and sync progress are kept separate per account. |

Let Automerge create a fresh actor for each writable copy of a document, including edits based on an older version shown in a form. Don't build actor IDs from task or device IDs. Test multiple tabs and reopening: loading the same stored bytes twice must not produce two writers with the same actor.

## 2. Documents and changes

Task list creation order is read from the timestamp on the Automerge document's root change, with record ID as a stable tie-breaker. It is display metadata, not a field in the task record or a clock used for conflict resolution.

Each record (a task, event, Handbook, module, timetable, slot or attachment) is one Automerge document holding its fields and a `trashed` flag ([CONFLICT.md section 4](../CONFLICT.md#4-task-lifecycle-protocol)). Records stay at schema version 1 until the first release. Automerge's file format and the Drive file format have their own versions.

- Use Automerge's own `change`, `merge`, `save`, `load` and conflict functions directly.
- Remember the exact version shown in a form. Apply the edit to that version and merge it into the current state, so values that arrived in the background aren't silently treated as seen.
- Write plain values, never toggles that would flip again if replayed. Deadlines are always written whole, so a conflict inside a deadline is rejected as invalid. A record's ID and scope never change. Check values, including every conflicting value, wherever data enters.
- Loading Automerge bytes doesn't check that they make sense for Moddue. Limit input size and reject corrupt or invalid data before it can replace good data. Keep data from unsupported versions for recovery instead of treating it as empty. Exact limits and supported versions are still to be set before release.
- Documents created separately never become one record because their IDs or names match. Check where an incoming document came from and that its scope is right; set aside incompatible documents instead of combining them.
- Retrying a save with the same request ID returns the stored receipt, even if other edits arrived since. Reusing a request ID for a different change is an error. An annotation's receipt keeps only a hash of what was asked for, without the version it was made from, because full copies of a large drawing would pile up with every move; a retry returns the annotation as it is now. A saved request is never re-applied to the latest document.

## 3. Change order and restart

Automerge's change history decides which change came after which, ignores duplicates and keeps simultaneous values as conflicts. It also picks the displayed value consistently. Clock time may be shown to the user but never picks a winner. Moddue keeps no device counters, clocks or field history of its own. A conflict review groups values by the change history that produced them, and recognises this device's changes from its own save receipts; nothing about devices is written to the synced document.

To save: prepare the change against the remembered version, then apply it to the latest saved document. Local read–merge–write goes through the SQL wrapper and the platform's database lock. Save the document, its query values, the upload marker and the request receipt together, and only report success after they are saved. A failed transaction leaves the previous state. If the result is unclear, look up the request receipt before doing anything else. Keeping the request ID across a real app restart is the app's job.

Receiving works the same way: save the checked document and its query row before recording that it was received. Receiving the same page twice is harmless. Never move the sync position past data that hasn't been saved or recorded as invalid; failures stay retryable and never silently drop records.

## 4. Note bodies (Yjs)

Note text uses Tiptap and Yjs ([ADL-010](../ADL.md#adl-010)); Automerge is not used for note text. Store each note's Yjs updates and its pending upload together in SQLite. Don't lose unsent updates when compacting them locally. Revision rules are in [CONFLICT.md section 7](../CONFLICT.md#7-notes-and-files).

A note's text is stored under its note ID, whether or not the note's record has arrived. Each edit adds a row, so tabs never overwrite each other. Counters decide what still waits to upload, because deleting text doesn't change a Yjs state vector. Edits still unsaved when the page closes are kept in the browser's local storage and saved on the next start; saving the same Yjs update twice changes nothing. Each upload is a full copy of the text, called a version, with an ID of its own; how versions are sent and received is in [note text](drive-transport.md#note-text).

## 5. Replacement and generations

Connection, replacement, backup copies, account separation and disconnect are decided in [CONFLICT.md section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards). Automerge doesn't handle any of this. Generation is chosen outside merging: the store's `merge(taskId, bytes, sourceScope)` takes the dataset and generation from the caller, because the task document doesn't contain them, and rejects a mismatch before writing. Replacement still needs staged data, saved backups and a tested way to switch over safely when two devices race. A document's current version is not a replacement lock and doesn't prove Drive has a copy.

## 6. Local tables (SQLite)

Tasks, events, Handbooks, modules, timetables, slots, folders, notes, attachments, content links and annotations share one set of tables for every record kind, keyed by `entity_type` and `entity_id`: `sync_record_documents`, `sync_record_views`, `sync_record_uploads` and `sync_record_receipts`. Each record is one Automerge document with a `trashed` flag, saved and checked the same way for every kind. An annotation's strokes and text are stored as single values (Automerge's immutable strings), because Automerge keeps other text character by character and checking a long drawing would be slow. Its query row keeps the record as JSON with its parent ID (`handbookId`, `timetableId` or, for an annotation, `attachmentId`; tasks, events, notes and attachments have none, since they can change module, and a content link has two ends, so it has none either and is found by listing links); the parent never changes after creation. Each device creates its own content link record with a random ID, because records with the same ID created on two devices can't be merged; a task or event and a file are linked while any live link record joins them, and unlinking deletes them all ([deletion rules](../CONFLICT.md#3-deletion-and-deliberate-restoration)). Several records can be saved in one transaction, such as a module and its classes. Every kind is sent to Drive the same way. The app's migration and the record store share these table definitions. `app_data` holds the active dataset and generation (1 for a new local database). Before the first release, development databases are reset rather than upgraded. `current_handbook` holds the Handbook this device has open in each dataset; it is a device preference and is never synced. `handbook_setup_draft` holds this device's unfinished Handbook setup in each dataset as versioned JSON (`version` 1: the step, the details as typed and the dates); it is checked when read, removed when the Handbook is saved or the draft is discarded, and never synced. `task_save_confirmations` records that a "task saved" notice was shown; it has nothing to do with uploads. `connected_google_account` holds the one Google account remembered on this device (`sub` and email); access tokens are never stored. `attachment_contents` records which file contents are stored on this device (content reference, size, SHA-256 and when it was last opened, which picks what the cache clears first), keyed by content reference alone because stored contents are shared by every dataset on the device; it is never synced. `attachment_uploads` records, per dataset and generation, each stored content's upload to Drive: its Drive file ID, the resumable session address, and whether it is uploading, failed (`quota`, `denied` or `damaged`) or done; no row means waiting, and it is never synced ([file contents](drive-transport.md#file-contents)). `available_offline` holds, per dataset and generation, the files (by attachment ID) and folders (by module ID, empty for General) kept available offline on this device; it is a device preference and is never synced, and marks from earlier generations of the active dataset are removed when stored contents are tidied. `cloud_datasets` records, per account, which cloud dataset this device syncs with and the claim file that decided it ([record transport](drive-transport.md#cloud-dataset)). `note_updates` holds each note's Yjs updates in the order they were saved. `note_bodies` holds, per note, the newest content version, when the text was last edited, how many local edits there are and how many Drive has, since when they have waited and whether to upload them at once. `note_versions` holds full copies of a note's text, saved here or received, with when and why each was saved and whether Drive has it. All three are keyed by dataset and generation. What each kind of row is saved with:

| Storage | Contents | Saved together with |
|---|---|---|
| Documents | The Automerge document, its ID and format version | Its query row and pending upload |
| Query rows (`sync_record_views`) | The record as JSON, parent ID, deleted flag, conflict summary and creation time (its first change, in seconds) for screens, so listing records opens no documents | Rebuilt from the same saved document |
| Pending uploads | The latest version waiting to upload, or the exact file prepared for Drive | The local change; a finished upload clears only the version it sent |
| Save receipts | Request ID, what was asked for and the saved result; for an annotation, a hash of what was asked for | The user's change; reusing a request ID for something else is rejected |
| Sync progress | Per-account, per-dataset, per-generation position in Drive's change list | The received page it refers to |
| Note text and versions | Yjs updates and full copies of the text | The counters that say what still waits to upload |

Documents are stored as base64 text so the existing SQL wrapper works unchanged. Query rows can always be rebuilt from documents and are never used as a merge source.

Pending uploads must never lose newer work: if upload A finishes after local save B, B stays pending. Sending a document again after a lost reply is safe. Save the exact upload file and its Drive ID before sending when the format requires it.

## 7. Drive publication (outline)

The [record transport](drive-transport.md) implements this for every record kind. The points below also apply to [note text](drive-transport.md#note-text) and [file contents](drive-transport.md#file-contents).

- Use the hidden app-data folder and the `drive.appdata` permission. Drive only carries Automerge data and separately stored note and file contents; it doesn't merge anything.
- Prefer unchangeable, size-limited files so two devices never overwrite each other's only copy. Don't use one editable "latest" file per task.
- Tag files so each account, dataset and generation finds its own. Duplicate files must be harmless.
- Discover new files with Drive's change list and saved page tokens. Before relying on it, handle the race between the first full listing and the change list, expired tokens, paging and missing or deleted files.
- Checkpoints can speed up setting up a new device, but only once they are proven to include all the history they replace. A successful upload is never a reason to delete history.


## 8. Open decisions and validation gaps

- A new cloud dataset is set up with claim files, and the earliest claim wins ([record transport](drive-transport.md#cloud-dataset)). Still to design: supported versions and size limits for release, and switching over during replacement.
- Choices still open for the user are tracked in the [ADL open decisions](../ADL.md#open-decisions) and [CONFLICT.md](../CONFLICT.md#10-open-decisions).
