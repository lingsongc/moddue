# Sync contracts

The rules that keep synced data correct on every device: how it is identified, changed, saved, sent and received. Automerge merges records, SQLite stores them on the device, and Google Drive optionally carries them between devices.

It holds rules that every device must follow or data is lost, duplicated or mixed up. It doesn't hold table layouts or function names, which the code shows. What the user sees in a conflict, deletion or account change is in [CONFLICT](../CONFLICT.md); the terms are in the [glossary](../DEVELOPER_GUIDE.md#storage-and-sync); what is written to Drive is in [Drive transport](drive-transport.md); why these technologies were chosen is in the [decision log](../DECISION_LOG.md#decision-7).

## 1. Identities

| Identity | What it means |
|---|---|
| Dataset (`appDataId`) | One whole workspace. Each Google account has one active cloud dataset. |
| Generation | A number that goes up when a cloud dataset is wholly replaced. Documents from an old generation are never merged into the active one automatically. |
| Record | Dataset, generation, kind and record ID together. Names never decide identity. |
| Automerge actor | Automerge's own ID for whoever is writing. Two writers must never share one at the same time. |
| Request ID | One user action and its save receipt, so a retry is recognised. |
| Google account | The account's stable ID. Credentials, workspaces, pending uploads and sync progress are kept separate for each. |

Let Automerge create a fresh actor for each writable copy of a document, including an edit based on an older version shown in a form. Never build one from a task or device ID.

## 2. Documents and changes

Each record is one Automerge document holding its fields and a `trashed` flag ([CONFLICT section 4](../CONFLICT.md#4-task-lifecycle-protocol)). Records stay at schema version 1 until the first release. The record, Automerge's format and the Drive file format each have a version of their own.

- **Edit what was shown.** Apply an edit to the exact version the form showed, then merge it into the current state, so values that arrived in the background aren't treated as seen.
- **Compare values and write Drive files as RFC 8785 canonical JSON**, so equal values have identical bytes on every device.
- **Long text that is replaced whole**, such as an annotation's strokes, is stored as a single value, because Automerge otherwise tracks every character.
- **Write plain values**, never toggles that would flip again if repeated. A value with several parts, such as a deadline, is always written whole. A record's ID and scope never change.
- **Check wherever data enters**, including every conflicting value. Loading a document successfully doesn't mean its contents make sense. Limit its size, and reject bad data before it can replace good data.
- **Keep what isn't understood.** Data from an unsupported version is kept for recovery, not treated as empty. Incompatible documents are set aside, not combined.
- **Separate documents never become one record** because their IDs or names match.
- **A repeated request changes nothing.** The same request ID returns the first result, even if other edits arrived since. Using it for a different change is an error.

## 3. Order and restart

Automerge's change history decides what came after what. Clock times may be shown, but never pick a winner. Moddue keeps no counters or clocks of its own, and writes nothing about devices into synced records.

- **Saving is one transaction**: the document, the values screens read, the pending upload and the receipt. The check that a record isn't deleted is part of it. Report success only after it. If the result is unclear, look for the receipt before trying again.
- **Receiving works the same way**: save the checked document before recording that it was received. Receiving something twice is harmless.
- **Sync progress never moves past data** that hasn't been saved or recorded as invalid.
- **Values kept for screens are a copy.** They can be rebuilt from the documents and are never merged from.
- **A finished upload clears only the version it sent**, so a save made meanwhile stays pending.

## 4. Note text

Yjs merges note text, and Automerge is not used for it. Revision rules are in [CONFLICT section 7](../CONFLICT.md#7-notes-and-files).

- Text is stored under its note's ID, whether or not the note's record has arrived.
- Each edit is added, never written over another, so two tabs can't lose each other's text.
- Edits still unsaved when the page closes are saved on the next start. Applying one twice changes nothing.
- Whether text still needs uploading is counted separately, because deleting text doesn't show in Yjs's own state.
- Unsent edits are never lost when local storage is tidied.
- Yjs's garbage collection stays on, so an old version is kept only by saving a full copy.

## 5. Replacement and generations

What the user is offered is in [CONFLICT section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards). Merging doesn't handle any of it: a document doesn't say which dataset or generation it belongs to, so the caller always supplies both, and a mismatch is refused before anything is written. A document's version is not a lock and doesn't prove that Drive has a copy.

## 6. What stays on the device

These are never synced: which Handbook is open, unfinished setup and import drafts, display settings, available-offline choices, which file contents are stored here, upload progress, and the connected account. Access tokens are not stored at all.

Links between a file and a task, event or note are records with random IDs, one for each device that made the link, because records created separately with the same ID can't be merged. The two are linked while any of those records is live, and unlinking deletes them all.

## 7. Sending through Drive

- Drive only carries data and merges nothing.
- Files never change once written, so two devices can't overwrite each other's only copy. Never use one editable "latest" file.
- Files are tagged so that each account, dataset and generation finds its own. Duplicates must be harmless.
- New files are found through Drive's change list. Nothing uploaded during the first full listing may be missed.
- A successful upload is never a reason to delete history. Checkpoints may replace history only once they are proven to include all of it.

## 8. Open decisions

- Supported versions and size limits for release.
- Replacement: staged data, saved backups, and switching over safely when two devices race.
- Choices still open for the user are in the [decision log](../DECISION_LOG.md#open-decisions) and [CONFLICT](../CONFLICT.md#10-open-decisions).
