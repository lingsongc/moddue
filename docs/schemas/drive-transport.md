# Drive transport

What Moddue writes to Google Drive and how devices read it: [records](#record-files), [note text](#note-text), [file contents](#file-contents) and [copies in My Drive](#copies-in-my-drive).

It holds the formats, tags and order of work that devices must agree on. It doesn't hold how much one run sends, timings or table names, which the code shows. The wider rules are in the [sync contracts](sync-contracts.md), and what the user sees is in [CONFLICT](../CONFLICT.md) and [PRODUCT](../PRODUCT.md). Replacement, unattended sign-in and trimming history are not covered yet.

## Files and tags

Everything synced is in the hidden app folder. A file is never changed after it is written.

| File | Tag | Other tags |
|---|---|---|
| Dataset claim | `moddueDataset=dataset-claim-v1` | Dataset and generation |
| Record | `moddueTransport=record-snapshot-v1` | Dataset, generation, record kind and ID |
| Note text | `moddueTransport=note-version-v1` | Dataset, generation and note ID |
| File contents | `moddueContent=attachment-content-v1` | Dataset, generation and content reference |

A device ignores files for another account, dataset or generation.

## Cloud dataset

Each Google account has one active dataset. Before the first sync, a device decides which one it uses:

1. List the claims. The one Google timestamped first wins, and the lowest file ID breaks a tie. **A listing that fails stops the sync; it never counts as an empty cloud.**
2. With no claims, upload one for this device's dataset, then list again to see who won. A retry reuses the same file ID.
3. If another claim wins, join that dataset only when this device has no live records. Otherwise upload nothing, keep the records and offer a merge.
4. Every later sync checks the claims again, in case an earlier one appears late. If none are found at all, stop and don't claim again.
5. A workspace already bound to one Google account is never claimed in, or synced with, another.

**Merging into an account's data.** The offer counts the live records on both sides, or shows no cloud count if it can't be known. Confirming checks that the winner is still the one previewed. Then, in one transaction, each live local record is copied into the winning dataset with the same ID and current values, and the device switches to it.

- Deleted records aren't copied, nor is a link unless both of its ends are. A record that already exists there is left alone, so repeating a merge adds nothing.
- A note's current text is copied and merges with any text already there. Its earlier versions aren't.
- Copies start a new history. If two devices copy the same record, the second copy is set aside as incompatible.

## Sync sessions

- One run at a time on a device, across all its tabs.
- The first sync binds the dataset to the Google account. A different account or workspace is refused after that.
- Each run has a session, and every local write checks in its own transaction that the session and workspace are still current. A cancelled or outdated run can't save anything.
- Disconnecting ends the session. An upload already on its way may still land, which is harmless.

## Record files

**Format.** Version 1 is the [record snapshot schema](record-snapshot.schema.json): one record's complete Automerge history, its identity, its sorted version markers (heads), and a length and hash to detect damage. The hash doesn't prove who made the file. The Google account isn't in it.

**Checks on receipt.** No unexpected fields; matching hash, length and version; a complete history; a known kind; valid values, including every conflicting one; and a document compatible with any copy already here.

**Limits** for testing are 1 MiB for a document, 2 MiB for its file and 256 KiB for the record as shown. Release limits are still open. A record over the limit stays pending and is reported as too large to sync, while the rest carry on. Nothing is cut short or deleted to fit.

**Sending.**

1. Upload each pending version as a new file. Records go first, then note text, then annotations, then file contents, so a long drawing session never holds up a task.
2. Confirm that what Drive stored matches what was sent.
3. Only then clear that pending version.

A failed or unclear upload leaves the version pending, and the next run sends it again as a new file. Both may have landed, which changes nothing for whoever receives them.

**Receiving.**

1. On the first sync, save a starting place in Drive's change list *before* listing files, then list them, then read changes from that place. Nothing uploaded meanwhile is missed.
2. Each file is checked and applied in one transaction, or its ID and the reason are recorded.
3. Progress moves past a page only when every file on it has been applied or set aside. Reading a page again changes nothing.

- Incompatible documents, and ones whose merge would break a record rule, are set aside for review. Damage on this device is never blamed on the remote file.
- A removed Drive file never deletes a record.
- If Drive no longer accepts the saved place in its change list, stop and keep everything. Recovering from that needs a later contract.
- Receiving a record doesn't queue it for upload, but a local change still waiting is updated to include it.

## Note text

Each file is a version: the note's whole text at one moment. A lost, late or repeated file does no harm, because any later one includes it. The files are also the note's [version history](../CONFLICT.md#7-notes-and-files).

- **Format:** the [note version schema](note-version-file.schema.json), holding the text as one Yjs v2 update, with the same size limits as records. A note over the limit stays on the device and is reported.
- **When:** after a pause in writing, at the latest a few minutes into it, and at once on leaving the note, hiding the app, Sync now, disconnecting, copying the note or merging into an account.
- **Sending:** every version Drive doesn't have, oldest first. A retry is a new file with the same version ID, and clears only the edits that version holds.
- **Receiving:** checked like a record, and the text must include every edit it depends on. In one transaction the text is merged and the version is added. A version already here changes nothing. Text may arrive before its note.
- **Newer notes:** a newer file format is set aside. A newer *content* version is accepted, because only [showing the note](../DECISION_LOG.md#decision-8) depends on it.

## File contents

A file's contents are written once and found by their content reference, so no Drive ID is needed in the synced records. Nothing deletes them from Drive, even when the file is deleted ([CONFLICT section 9](../CONFLICT.md#9-retention-and-cleanup-boundary)).

- **Upload:** once for each dataset and generation, after the records, for every file the dataset names, deleted ones included. It resumes where it stopped. It counts as done only when Drive's size and hash match.
- **Failures:** being offline, slow or refused for a moment waits for the next run. Full storage, refused access and contents that don't match wait for the user to retry.
- **Download:** resumes where it stopped, then the whole file is checked against its size and hash before it can be opened.
- **Duplicates:** two devices may upload the same contents. Any copy that matches will do, and one that doesn't is skipped.

## Copies in My Drive

[Save to Google Drive](../PRODUCT.md#google-drive-copies) writes ordinary files that sync never sees and Moddue never changes afterwards.

- **Folders** are tagged `moddueCopy=folder-v1`, with `moddueFolder` set to `root`, `general` or the module's ID. They are found by tag, so renaming or moving one doesn't make a second.
- **Files** are tagged `moddueCopy=file-v1`, with `moddueCopyOf` naming what was copied: the content reference and, for an annotated PDF, a colon and the annotations' fingerprint. A copy with that exact tag still in its folder is not made again. Drive limits a tag to 124 bytes, name included.
- **The fingerprint** is the SHA-256, in lowercase hex, of the [canonical JSON](sync-contracts.md#2-documents-and-changes) of the PDF's live annotations sorted by ID, without `appDataId`. It is the same on every device, and the annotations are read once for both the fingerprint and the drawing.
- **A copy that arrives damaged** is deleted by its ID. It is the only thing Moddue ever deletes in My Drive.
- **A picked file** has its name, type and size checked before anything downloads, then the same checks as a file added from the device.
