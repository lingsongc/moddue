# Conflict, deletion and recovery rules

This document is the single source for what happens when devices disagree: merging edits, conflicting values, deleting and restoring, the recovery bin, how long recovery lasts, and what happens when an account is connected, replaced or disconnected. Other documents link here instead of repeating these rules. How data is stored and sent is in the [sync contracts](schemas/sync-contracts.md); why the technologies were chosen is in the [ADL](ADL.md).

## Status and scope

Everything below is agreed unless it is marked as open or deferred.

The rules apply to every kind of Moddue record: handbooks, modules, folders, tasks, notes and files. Tasks are built first. Notes and files have extra rules in section 7.

### Terms

- **Automerge:** the library that merges edits from different devices. It records the history of every change, so it knows which edits were made after seeing others.
- **Causal history:** that record of which change came after which. "Later" in this document means "made after seeing the earlier change", not "has a later clock time".
- **Conflict:** two devices set the same field to different values without seeing each other's change. Automerge keeps both values; one is shown and the other stays available.
- **Tombstone:** what remains of a deleted record: its ID, its history and its last values. It keeps the record recoverable and stops old devices bringing it back.
- **Dataset:** one complete Moddue workspace (all handbooks, tasks, notes and files).
- **Generation:** a number that goes up when a cloud dataset is wholly replaced. Data from an old generation is never merged into a new one automatically.

## Interaction principle

Deal with ordinary collisions automatically, keep anything that might be wanted later, and only interrupt the user when they can do something useful. A conflicting field shows a small indicator on the item. A collision between an edit and a deletion stays silent. Failed saves and risky workspace choices still get clear messages. Recovery history is there when the user looks for it; the app doesn't announce every sync event.

## 1. Identity and history-aware merge

- Records are matched by their ID and merged using their change history. A change made after seeing an older value replaces it; changes made without seeing each other are combined. Upload time, reconnect time and clock time never decide which change is newer.
- A missing record is not a deleted record. Only an explicit delete counts. An old, unchanged copy simply accepts a known deletion without reporting a conflict.
- Records created separately stay separate, even if they have the same name. The app may suggest that two handbooks or modules match, but only merges them if the user confirms.
- Merging never brings back a record that was explicitly deleted. Edits made at the same time stay recoverable under the rules below.
- How records reference and own each other is in the [data model rules](schemas/README.md#data-model-rules). Content links don't own anything and never cause deletions. Problems such as broken ownership, folder loops or missing references are never fixed by silently deleting records or clearing IDs; exactly how they are reconciled is still open.

## 2. Structured field conflicts

Field merging uses Automerge's own history and conflict tracking. Moddue does not keep its own version counters, clocks or winner rules. Task fields are `title`, `moduleId`, `category`, `status`, `deadline` and `description`. Event fields are `title`, `moduleId`, `when` and `description`.

- When a form opens, remember the exact version of the record it shows. Apply the user's change to that version, then merge it with the latest stored version. Changes that arrived in the background must not count as seen just because the user saved.
- A change made after seeing a value replaces it. Changes to different fields are combined. Receiving changes twice or out of order never brings back a replaced value.
- When two values conflict, show the one Automerge picks. Its choice is consistent on every device but is not based on clock time.
- If both devices chose the same value, there is no conflict to show. Different values stay available to inspect and recover. Every normal view, including calendar deadlines, uses the displayed value.
- A live item with unresolved conflicts shows one small indicator, however many fields conflict. Opening it shows the other values. No popups, repeated alerts, per-field notifications, conflict inbox or forced choice.
- A deadline is one value: its instant, timezone and entered date/time are always written and chosen together, never separately. An event's dates and times (`when`) are one value in the same way.
- Resolving a conflict writes a fresh value based on what the user reviewed, even if they keep the displayed one. It resolves only the values they saw. Editing a different field doesn't resolve it, and a change the user hasn't seen yet can create a new conflict later.
- Keep the history needed to stop old values coming back. A value no longer being shown is not permission to delete history (see section 9).

## 3. Deletion and deliberate restoration

- A deletion wins over edits made at the same time, whatever the device clocks say. Editing a field never undeletes a record. The record stays deleted and the edits are quietly kept in its history.
- A deleted record has one entry in the recovery bin, with its existing ID. No separate copy for the edits, no edit-versus-delete warning, no review prompt and no unread state.
- A restore only cancels the deletions it knew about. If another device deleted the task without this device knowing, the task stays deleted, even if this device briefly showed it restored. Clock time never decides.
- Restoring keeps the same ID and brings back the merged record, including edits made while it was deleted and any unresolved conflicts. It doesn't roll fields back to how they were at deletion or quietly resolve conflicts.
- An edit that arrives late joins the field history, before or after a restore. A value that was already replaced can't win just by arriving late; a genuinely simultaneous value can add a conflict.
- Two devices restoring the same deletion produce one record, not two. Deleting it again later works normally.
- Keep a tombstone for every deleted record so the bin works and old devices can't bring the record back. Not appearing in normal views doesn't mean the record has been erased.
- Moddue manages its own recovery. Hidden Drive files and the Drive trash are not the app's recovery bin.

### Containers and shared files

- A folder holds notes, files and other folders, and stays in its module; notes and files can move anywhere. If two devices move folders into each other, the folder with the lowest ID is shown at the module's top level on every device.
- Deleting a container (such as a folder) moves it and everything it owns, at every level, into the bin. Restoring it brings back what that deletion moved, with the same IDs and merged data.
- Ownership follows the data model (a module owns its classes, tasks, events, files and notes; a folder owns its subfolders, notes and files; a note owns its text; a PDF owns its annotations). Content links and other references don't count.
- Restoring a container only reverses its own deletion. Items deleted separately before it stay deleted, and so does anything another active deletion still covers.
- Deleting a module is one deletion, of the module itself. Its classes, tasks, events, files and notes count as deleted for as long as the module is, without being changed themselves. Anything added to the module on another device that hadn't seen the deletion is therefore in the bin too, and comes back with the module. Deleting a folder works the same way for everything inside it, and deleting a PDF for its annotations.
- One task, event, file or note can be restored on its own from a deleted module. It moves to General and stays there if the module is restored later. An item that was also deleted separately is restored the same way. A note or file restored on its own from a deleted folder moves to its module's top level.
- Nothing can be saved into a module this device knows is deleted: say so, keep what was entered, and let the user choose another module for a task or restore the module in the timetable editor.
- A file shared with an item outside the deleted container stays available through that item. Deleting the container never removes the file from the other item. The container keeps its link to the file for restoring, without copying the file.
- A link between a file and a task, event or note owns nothing. Deleting the task, event or note leaves the file alone and keeps the link, so Restore brings it back. Deleting the file hides it from every task, event and note it is linked to until it is restored. The same file linked to the same task on two devices is one link, and removing it removes every device's copy; a link added on one device while another removes it stays.
- Deleting a container is as quiet as deleting one item: no separate copies and no notice for each child. Moving to the bin doesn't erase note text, file contents or sync history.
- Exact ownership for unclear links, simultaneous moves and records that arrive in pieces needs testing for each record type before it is built. The rule above is agreed; tasks come first.

## 4. Task lifecycle protocol

Each task has a true/false `trashed` field alongside its other fields. How task documents are stored is in the [sync contracts](schemas/sync-contracts.md#2-documents-and-changes).

### Lifecycle projection

- A new task has `trashed` set to false. Ordinary edits never touch it.
- Delete sets it to true, based on the version the user saw. Restore explicitly sets it to false, based on the deleted version the user saw, even if it already displays as false.
- A task counts as deleted if any of its current conflicting `trashed` values is true. This one rule makes deletion win without timestamps or extra bookkeeping.
- A restore cancels the deletions it saw. A deletion it didn't see stays and keeps the task deleted. Two restores of the same deletion give one live task, which can be deleted again later.
- Delete and restore don't change any other field. A deleted task keeps its merged values and conflicts, a late edit updates the same bin entry, and restoring shows those merged values.

### Editing a deleted or live task

- Edit, delete and restore all follow the "remember the version the form showed" rule in section 2. An edit made while the task was live can still merge after another device deletes it. Saving against a deletion this device already knows about follows section 5.
- Invalid or unsupported data never overwrites good data or restores a task by accident. How incoming data is checked is in the [sync contracts](schemas/sync-contracts.md#2-documents-and-changes).

## 5. Outdated edit screens

- If the device already knows the task was deleted when the user saves, say it was deleted and keep the draft so it can be copied. Save doesn't restore the task or throw away the draft. The user can restore from the bin and then edit.
- If the deletion hasn't reached the device yet, save as normal. When the deletion arrives, the task quietly stays deleted with the edit kept in its bin entry. No warning and no extra copy.
- Checking for deletion and saving must happen in one transaction, so a deletion can't slip in between. The form's remembered version stays separate from changes that arrived in the background.
- Loading, a failed save and an interrupted confirmation all keep the draft. Screen layout and keeping unsaved drafts across a restart aren't decided by this document.

## 6. Basic recovery bin

- Deleted items and replaced copies go into the same bin and are removed automatically after 30 days (section 9). Workspace copies kept before a merge or replacement use this bin too; restoring a workspace still goes through the merge/replace choices in section 8.
- Each entry shows what it contains, whether it was deleted or replaced, when it expires, and Restore. Copies that exist only on this device are labelled. **Empty bin** is in the first release and asks for confirmation that those items can no longer be recovered. There is no per-item permanent delete in the first release.
- One entry per deleted record, using its ID and merged values. Receiving the deletion twice or two devices deleting it still gives one entry.
- Late or simultaneous edits update that entry quietly, with no warnings, extra copies, review prompts or unread markers.
- If a deletion the device hadn't seen hides a restored record again, it quietly goes back to the bin. Restoring stays a deliberate action (section 3).
- Restore brings back the merged record with its unresolved conflicts. It never creates a new record or picks field values silently.
- Saving a form for a task the device knows is deleted gets the message and kept draft from section 5. That answer to a save is different from an unprompted sync warning.
- Field conflicts on live tasks, sign-out warnings and other error messages follow their own rules. The bin's controls are decided; its web and app view layouts still need designing. Expiry follows section 9.

## 7. Notes and files

- Note text merges through Yjs, one Yjs document per note. Never "last save wins" for the whole note, and no home-made text merging. Note details such as title and folder follow the field rules above.
- Leave Yjs garbage collection on. Save a full version before the first edit made in Markdown source mode, before a restore, before a Markdown edit replaces a block another device changed, and at most once an hour while editing without uploading. Keep supported visual/Markdown round trips lossless; if a conversion can't be done safely, keep the previous revision and tell the user instead of losing content.
- A file placed in a note's text is linked for as long as the merged text holds it, so its links follow the text's merging, Undo and Restore.
- Renaming notes or moving folders keeps note links and history working, even while someone else is typing.
- Markdown source mode merges block by block and keeps other devices' edits to other blocks. If the same block changed on another device, the Markdown edit is applied and the other text is kept as a version.
- A note's history belongs to the note and is the same on every device. Every uploaded copy is a version; the list shows about one an hour, plus every version saved before a risky change. Each device keeps the versions it lists, so previews work offline. Offline or without Google, the versions on this device are shown, and those not yet uploaded upload later.
- Restoring a version adds its text as a new edit, which syncs like any other, and never removes what came after it from the history.
- A file's contents never change after it is added, so they never conflict. A PDF changed in another app is added as a separate file.
- PDF annotations are kept apart from the PDF, each as its own record. Annotations made on different devices are all kept; changes to the same annotation follow the field and deletion rules above. Its position is one value, so if two devices move the same annotation, one result is shown. Pen strokes made close together are stored as one annotation, and what was done to its strokes is one value too: if two devices change different ones while apart, one device's changes are shown. Restoring a PDF brings back its annotations, except those deleted separately. A copied PDF has its own annotations, so changing either copy leaves the other alone. A picture on a PDF merges like any other annotation, and its image never changes. Deleting the picture keeps the image, so Undo and Restore bring the picture back.
- Freeing downloaded copies to save space is not deleting a file. A file may be unavailable offline; recovery and export must never claim missing contents are present.

## 8. Connection, replacement and account safeguards

- When a device with local data connects to an account that already has cloud data, offer three choices: **Merge and sync**, **Replace local with cloud and sync**, or **Replace cloud with local and sync**. Before confirming, show what will be added, matched, in conflict and replaced, with counts. Failing to load the cloud data never means the cloud is empty. Cancel leaves everything as it was.
- Exception: the Replace choices are deferred. Only **Merge and sync** and **Cancel** are offered, the preview shows how many tasks and Handbooks are on this device and in the cloud, and no copy is kept before a merge, because a merge only adds data.
- Keep a copy of what existed before a merge or replacement, without creating a second active cloud workspace. For **Replace local with cloud**, save the local workspace and its unsent changes separately before switching, and keep that copy for **30 days** (section 9). It is an inactive backup: it never syncs and never overwrites the chosen workspace by itself.
- For **Replace cloud with local**, keep the previous cloud workspace for the same **30 days**. Copies in either direction are inactive backups, not extra workspaces.
- A replaced local workspace goes in that device's bin; a replaced cloud workspace goes in that Google account's bin on Drive. Device-only copies are labelled as such and aren't available on other devices.
- If a required backup copy can't be saved, report it and stop, leaving the current workspace untouched. List any file contents that are missing; a backup copy doesn't claim to be a complete portable backup. Its format, where it is physically stored and the recovery screens still need designing.
- Recovering a kept workspace uses the same previewed merge/replace choices. There is no separate automatic undo.
- The current workspace stays active until a replacement is fully finished. An interrupted attempt can be retried without importing twice or switching to half-finished data; tell the user when they need to act.
- **Replace cloud with local** starts a new cloud generation. **Replace local with cloud** joins the existing cloud generation and doesn't start another. Changes from an old generation are never applied to a new one automatically. Replacing local stops the old unsent changes from being uploaded, but keeps them recoverable. Repeated confirmations or retries never import twice or activate a partial replacement.
- A device returning with data from an old generation keeps its local data and unsent changes, stops uploading them, and shows the same three previewed choices. Cancel keeps local data with uploading paused. A confirmed merge imports the accepted data into the current generation; it never blindly replays the old changes or merges documents from another generation. How IDs map across generations still needs to be worked out and tested.
- A replacement is confirmed against the cloud data the user reviewed. If another device replaces it first, stop, keep local work and show the choices again with the latest cloud data. Reading and then writing is not enough to make this safe. Half-written data must never become active.
- **A dedicated Undo merge is deferred beyond the first release.** Work from before a merge is recovered through the bin using the same merge/replace choices. If an undo is added later, it must keep later edits rather than reinstalling an old snapshot.
- **Portable backup and restore is required for the first release**, including exporting without Google and importing on a new device without Google. A backup includes active content, unexpired bin contents, note content and any attached files that are on the device. Before exporting, offer to download missing files; the user can also export an incomplete backup that clearly lists what is missing. Never call an incomplete backup complete. Its format, version label and restore checks still need designing.
- Restoring a backup into an existing workspace offers previewed **Merge** or **Replace**. Before replacing, save the current workspace to the bin with the same backup and failure rules. Importing a backup never connects or switches Google accounts by itself.
- Each Google account's workspace, unsent changes and origin are kept separate when switching accounts or disconnecting. Account A's work is never uploaded to account B unless the user explicitly chooses.
- Signing out first tries a final sync in both directions, keeping conflicts. Then it disconnects Drive and the user keeps working locally. Report only what was confirmed as synced; other devices may still change things afterwards.
- If the user is offline or the final sync fails, offer retry, cancel, or disconnect anyway with a warning about stale data and unsent work. Unconfirmed work is kept; an upload that might have failed isn't treated as done. File downloads must distinguish files that are on the device from files that are only in the cloud.
- Disconnecting keeps files already downloaded and offers to download the rest first. List files that still aren't on the device; if the user continues without them, warn that they won't be available offline. A failed or partial download is never reported as complete.
- A separate **Remove local data from this device** action disconnects sync and deletes this device's workspace and downloads, without deleting the cloud copy or sending deletions to other devices. Its confirmation warns about unsent work that would be lost. It is separate from ordinary disconnect (which keeps local data) and from automatic bin expiry.
- After an ordinary disconnect, keep IDs and history so reconnecting to the same account works. How replacement is coordinated and what backup packages contain still need designing. A cloud-wide wipe is deferred beyond the first release. Empty bin only removes bin contents, never the active workspace.

## 9. Retention and cleanup boundary

Deleted items and replaced copies stay in the bin for **30 days** and are then removed automatically, unless the user confirms **Empty bin** sooner. This is decided. The same 30 days covers kept conflicting values, workspace copies from merges and replacements, and note revisions. Work that a device receives late gets its own 30 days from when it arrives, even if the edit or deletion is older. Receiving the same work again doesn't restart the clock. Note versions are the exception: each stops being shown 30 days after it was saved, on every device, without coordination. Deleting their Drive files belongs to history trimming.

Low storage never shortens the 30 days. In the first release, free space by removing downloaded copies that can be fetched again, keeping anything unsent, available offline or needed for recovery. A copy can be fetched again only while a Google account is connected and its upload to the current dataset and generation is confirmed done. Automatic trimming keeps cached copies under 1 GB, clearing the least recently opened first and skipping any opened in the last 10 minutes, which another app may still be showing; Clear downloaded files skips that wait. Contents a deleted file names are cleared on the same terms, because Restore can fetch them again. If that isn't enough, explain the storage problem and ask the user to free space. A replacement that needs a backup copy stops without changing anything if the copy can't be saved. Never report a save as successful if storage couldn't keep it.

What the user sees expiring is separate from the sync history kept behind the scenes. Keep enough history (including tombstones) to stop old devices bringing back deleted, emptied or replaced content. Prove that checkpoints, rebuilding a device from scratch and trimming history are safe before deleting any history. Neither expiry nor Empty bin is permission to delete tombstones unsafely. Removing local data from a device follows section 8 and never deletes cloud data.

## 10. Open decisions

Still to design or test (the product rules above are decided):

- The bin's web and app view layouts, using the controls in section 6.
- How 30-day expiry is coordinated across devices, storage limits, and when trimming sync history becomes safe. Low storage never shortens the 30 days.
- How the container and shared-file rules map onto content links, including links whose ends arrive in pieces.
- How replacement, merging across generations, backup packages, missing files, disconnect downloads, device removal and Empty bin work in detail: formats, storage locations and screens.
- Restoring with an unsaved draft is deferred and doesn't block current work.
- How a record is resolved when changes to different fields combine into an invalid record, such as one device moving a class's start and another its end so that it ends before it starts. Until this is decided, the other device's file is set aside and each device keeps its own version.
