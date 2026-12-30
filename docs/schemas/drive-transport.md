# Drive record transport

How the sync in `src/shared/sync/drive` uploads and downloads records of every synced kind (tasks, events, Handbooks, modules, timetables, slots, folders, notes, attachments, content links and annotations), [notes' text](#note-text) and the [contents of files](#file-contents). Replacement, renewing sign-in and trimming history are not part of it. The wider rules are in the [sync contracts](sync-contracts.md) and [CONFLICT.md](../CONFLICT.md).

## File format and checks

Version 1 of the file format is described by the [record snapshot schema](record-snapshot.schema.json). Each Drive file is never changed after upload and holds one record's complete Automerge history, plus:

- the record's kind (`entity`), the record schema version (1) and the document's current version markers ("heads"), sorted;
- the dataset, generation and record ID (`entityId`);
- the document bytes as base64, their length and their SHA-256 hash;
- `publicationId`, the Drive file ID chosen before upload.

The Google account ID is kept on the device to separate accounts; it is not stored in the file and is not a credential.

When a file is received, the app checks: no unexpected fields, valid base64, matching hash, length and heads, a complete history, a known record kind, valid values for that kind (including every conflicting value), an unchanged record ID, and that the document is compatible with any copy already on the device. The hash only detects corruption; it doesn't prove who made the file.

Size limits for testing are **1 MiB** of document bytes, **2 MiB** for the whole file and **256 KiB** for the record as shown on screen, including conflicts and heads. The last is checked after loading the document. These are test limits, not release limits, and they don't bound the memory or time Automerge needs to load a hostile file; that is still open. A local record over the limit stays pending and is reported as too large to sync; the run carries on with other uploads and discovery. An oversized or unreadable download is recorded so it can be recovered; a small malformed or newer-version file keeps its original contents. Nothing is cut short, trimmed or deleted.

## Cloud dataset

Each Google account has one active cloud dataset. Before the first sync, this device decides which one it uses:

1. List the dataset claims in `appDataFolder`: small files that never change, tagged `moddueDataset = dataset-claim-v1` with the dataset and generation. The claim Google timestamped first wins; on a tie, the lowest file ID. Claims with invalid tags are ignored. A listing that fails stops the sync; it never counts as an empty cloud.
2. With no claims, record a claim for this device's dataset in `cloud_datasets` with a Drive ID chosen in advance, upload it, then list again. An unclear upload reply is settled by that listing, and a retry reuses the same ID. If this claim wins, the device is bound to it.
3. If another claim wins, this device joins that dataset only when it has no live records of any kind in its current local dataset, checked in the same transaction that switches the local dataset ID. Otherwise it stops without uploading, keeps its records and offers a merge (below). A losing claim file stays in Drive and is harmless.
4. Every later sync lists the claims again. If a different claim now wins (a race seen late), the device joins it under the same no-records rule, or otherwise stops without uploading, keeps its local data and offers a merge. If no claims are found at all, it stops rather than claiming again.
5. A local workspace already bound to another Google account is never claimed in, or synced with, a different account.

**Merge.** The offer counts this device's live records and the distinct records among the winning dataset's files (from their `entityType` and `entityId` tags; if any file lacks them, no cloud count is shown). A failed listing is an error, never a count of zero. Confirming re-lists the claims first and stops if the winner is no longer the one previewed. Then, in one transaction, each live local record is created as a new Automerge document in the winning dataset with the same kind, ID and current values, queued for upload; the Handbook this device had open stays open; and the device switches to and binds that dataset. Deleted records aren't copied, nor is a content link unless its task or event and its file are both copied, and a record that already exists there is left alone, so a repeated merge copies nothing twice. The earlier dataset's rows stay in the database, unread. Copies have fresh histories, so old edit history and conflicting values aren't carried over, and if two devices copy the same record, the second copy is set aside as incompatible.

## Account binding and sessions

The app asks Google which account an access token belongs to. The first sync binds the dataset and generation to that account on this device. After that, a different account, or a local workspace with a different identity, is refused. Only one sync runs at a time across the device's tabs and windows: a run holds the browser lock `moddue-sync`, and a run started meanwhile waits for it. Each sync run gets a new session ID, which cancels older sessions; disconnecting cancels only its own session. A run whose session was cancelled stops without reporting an error. Every local write checks, in the same transaction, that its session and the local workspace are still current, so a stale run can't save anything; the run also checks before each discovery page.

Disconnecting cancels the running sync's outstanding Drive requests and ends its session. A request already sent may still complete in its original account after a disconnect, but its reply can't advance progress or clear pending work. Because the upload file never changes, a later signed-in run can check it. Switching accounts and replacing workspaces are not built.

## Publication

1. A run handles a limited number of files. It sends annotations last, after every other kind of record and any [note text](#note-text) that is due, so a long drawing session doesn't hold up a task, a note or the PDF's own record. For each of these groups it asks Drive for one batch of new file IDs, one per pending version it will upload. It builds each snapshot file from the pending version under its new ID.
2. Upload it as a file in the hidden `appDataFolder`, tagged `moddueTransport` with this format (`record-snapshot-v1`), dataset, generation, record kind and record ID. The kind and ID tags let a device count the account's records without downloading them. Runs start from Sync now or from the automatic triggers (open, reconnect, foreground, coming online, shortly after a local save, or when [note text](#note-text) is due), one at a time. Saving an annotation asks for a run at the times note text is due: after 60 seconds without another, after 5 minutes of drawing, or at once when the PDF is closed or the app is hidden. A run started for another reason sends waiting annotations too; a failed run is not retried until the next trigger.
3. The upload reply gives the stored size and Drive's SHA-256 checksum, which must match the file sent. If Drive reports no checksum, download the contents and compare them instead.
4. Clear the matching pending version. A newer pending version is kept. The "task saved" notices on screen are separate.

A failed or unclear upload (a timeout, a server error, a lost reply, or a crash before step 4) stops the run and leaves the version pending. The next run uploads it again as a new file under a new ID; the earlier upload may also have landed, leaving two files with the same document version. That is harmless: receiving a document version already merged changes nothing. Removing such duplicates belongs to history trimming ([ADL open decisions](../ADL.md#open-decisions)).

Google documents [generated IDs](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/generateIds).

## Discovery and application

Before listing files, get and save a starting position in Drive's change list. List the matching files, then read changes from that starting position, so nothing uploaded during the listing is missed. The position is saved in `drive_bindings.progress_json` and moves past a page only after every file on it has been applied or set aside. A page read again after a crash or failed write is handled again from the start; merging a file already applied changes nothing, so this costs only the repeated downloads.

Each file is downloaded, checked and applied in one transaction with its query row, or its ID and the reason are recorded in `drive_skipped`. The store's `receive` and `acknowledgeInTransaction` run inside transport transactions; ordinary saves keep their own transactions. If the database write fails, the run stops without moving the position, so the next run applies the file again. Incompatible documents, and documents whose combination with the local one breaks a record rule (such as a class ending before it starts), are set aside for review; a set-aside file stays on Drive, so it can be downloaded again for review. Local corruption or storage errors are reported as such, not blamed on the remote file.

Files for other accounts, datasets or generations are ignored. A notice that a file was removed never deletes a record, and data already received is kept. A listed file that later can't be downloaded is recorded for review. If Drive rejects a saved listing page token, the listing restarts from its first page with the same starting position, once per run. If Drive rejects the saved Changes position, the run stops and keeps local data and pending work; it doesn't reset the workspace or assume the position expired. Recovering from missing cloud history needs a later contract.

Receiving a record doesn't queue it for upload. If the record also has local unsent changes, the pending version is updated to include what was received, so local edits aren't lost. Screens are told to refresh after a received change is saved, at most about twice a second while more arrive and once more when the run ends, even if it breaks off; a failing listener never affects saved data.

Each run does a limited amount of work and reports whether another run is needed. Files set aside are counted across runs. Catching up with Drive doesn't mean other devices won't upload more afterwards.

## Note text

A note's text travels as versions: each file holds the note's whole text and is never changed. A lost, late or repeated file does no harm, because any later one includes it. The files are also the note's [version history](../CONFLICT.md#7-notes-and-files).

- **File:** version 1 of the format is the [note version schema](note-version-file.schema.json): the note ID, the version's own ID, when and why it was saved, the content version, and the text as one Yjs v2 update in base64 with its length and SHA-256. It is tagged `moddueTransport=note-version-v1`, `appDataId`, `generation` and `noteId`.
- **When:** a waiting note is due once it has been unedited for 60 seconds or has waited 5 minutes. Leaving the note, hiding the app, Sync now, disconnecting, copying a note and merging into an account make it due at once. Text that isn't due doesn't ask for another run.
- **Upload:** after every other kind of record and before annotations in the same run, within the same work limit and session checks. The run saves each due note's text as a version, then uploads every version Drive doesn't have, oldest first, checking what Drive stored as for records. The upload clears only the edits that version holds, so text typed meanwhile keeps waiting. A failed or unclear upload is sent again as a new file with the same version ID.
- **Checks on receipt:** as for records: no unexpected fields, matching file ID, dataset, generation, length and hash, and text that includes every edit it depends on. Another format version is set aside as unsupported. A higher content version is accepted, since only [showing the note](../ADL.md#adl-010) depends on it.
- **Applying:** record files and versions share one listing and one position in Drive's change list. In one transaction, the text is merged into the saved text and the version is added. A version ID already on the device changes nothing. Text can arrive before its note's record and is kept. Received text isn't queued for upload.
- **Limits:** 1 MiB of Yjs data and 2 MiB for the whole file. A larger note stays on the device, keeps waiting and is reported as too large to sync; other notes carry on.
- **Merging into an account's data** copies each live note's current text, not its earlier versions. It merges with any text the account's data already has for that note.
- **Counting records** for a merge offer ignores note versions.

## File contents

A file's contents are a separate Drive file in the app folder, named `<id>.bin`, written once and never changed. Its app properties are `moddueContent=attachment-content-v1`, `appDataId`, `generation` and `contentRef`, so a device finds them by the file's content reference without any Drive ID in the synced records. The Drive ID is reserved with `generateIds` when an upload starts. Contents are never deleted from Drive, including for deleted files ([CONFLICT §9](../CONFLICT.md#9-retention-and-cleanup-boundary)).

- **Queue:** every content stored on the device that a file in the dataset names, deleted files included, uploads once per dataset and generation. `attachment_uploads` records its progress ([sync contracts §6](sync-contracts.md#6-local-tables-sqlite)); no row means waiting.
- **Upload:** a resumable session, sent in 8 MiB pieces with a 120 second timeout each, after the record sync in the same run and under its session checks. A run sends at most 32 MiB and reports whether more is left. A saved session resumes from the size Drive reports; an expired one, or one Google keeps refusing while other Drive requests get through, starts again. A new session first checks the local contents' SHA-256 against the version. Being offline, timing out, rate limits and server errors wait for the next run. Drive storage full, refused access and contents that don't match fail the upload until it is retried. Uploads wait on Android while File transfers is Wi‑Fi only and the device is on mobile data.
- **Confirmation:** an upload counts as done only when Drive's size, and its SHA-256 when given, match the version.
- **Download:** ranges of 8 MiB are added to whatever an earlier attempt left, then the whole is checked against the file's size and SHA-256. The contents and a done upload row are recorded in one transaction that checks the dataset and generation are still this device's. One download runs per content at a time.
- **Duplicates:** two devices can upload the same contents. Any copy whose size and checksum match will do; a copy that doesn't is skipped and the next one tried, and when none matches the download reports that it couldn't be downloaded correctly.

## Copies in My Drive

Save to Google Drive writes ordinary files in My Drive, outside the app folder. Sync only lists the app folder, so it never sees them, and Moddue never changes a saved copy afterwards.

- **Folders:** a folder tagged `moddueCopy=folder-v1` with `moddueFolder` set to `root`, `general` or the module's ID. They are found by tag, so renaming or moving one in Drive doesn't make a second.
- **Files:** tagged `moddueCopy=file-v1` and `moddueCopyOf`, which says what the copy was made from: the file's content reference, and for a PDF with annotations also a colon and their fingerprint. A file whose copy with exactly that tag is still in the folder, and not in Drive's bin, is skipped.
- **Fingerprint:** the SHA-256, as lowercase hex, of the canonical JSON of the PDF's live annotation records sorted by ID, without `appDataId`, so it is the same on every device. With the tag's name it takes 113 of the 124 bytes Drive allows.
- **Annotated copies:** the marks are drawn into a copy of the PDF, which is kept in the device's file storage under a temporary reference while it uploads. The annotations are read once for both the fingerprint and the drawing.
- **Upload of a copy:** a resumable session in 8 MiB pieces after checking the local contents' SHA-256. The session isn't saved, so a save cut off partway starts that file again. A finished copy whose size or SHA-256 doesn't match is deleted by its ID, the only file Moddue ever deletes in My Drive. A browser lock lets one tab save at a time.
- **Access:** a request Google refuses with 401 is reported to the account connection and sent once more if access was renewed for the same account. A 403 for a missing scope marks file access as not allowed on the access it refused, and isn't retried.
- **Adding:** a picked file's name, type and size come from Drive and are checked before anything downloads; the contents then go through the same checks as a file added from the device.
