# Conflict, deletion and recovery contracts

This is the authoritative reference for conflict management, history-aware merge, deletion, restoration, the basic recovery bin and retention. Other documents link here rather than restating these rules. Automerge persistence, durable restart and publication mechanics remain in [sync contracts](schemas/sync-contracts.md); architecture choices and their reasons remain in the [ADL](ADL.md).

## Status and scope

The product rules below are agreed unless explicitly marked provisional, proposed or open. Automerge is the selected merge engine for structured records, starting with tasks; SQLite remains the local database and Google Drive remains the optional sync transport. The task core in `src/sync` uses native Automerge documents and an explicitly initialized SQLite store; it is not called by app saves.

The policy applies across Moddue records, including handbooks, modules, notebooks, folders, tasks, notes and files. Entity-specific content handling follows section 7. Tasks are the first implementation/validation target, not the limit of the shared policy.

Native task tests validate captured-view changes, merged bin values and deletion precedence. File-backed Node SQLite tests cover atomic persistence, durable retries, reopen/process interruption and concurrent processes through the existing SQL wrapper. These checks do not establish browser/Android durability, app integration, Drive sync or recovery UI. Container cascades, replacement, account workflows and note sync remain unimplemented.

## Interaction principle

Handle routine collisions automatically, preserve recoverable data and report problems when the user can usefully act. Same-field conflicts use a small item indicator; deletion collisions stay quiet. Failed saves and destructive workspace choices still need clear feedback. Recovery history is available on demand, without reporting every sync event.

## 1. Identity and history-aware merge

- Merge records by stable identity and causal history. A causally later change supersedes an unchanged ancestor; independent changes combine. Upload time, reconnect time and a larger wall-clock timestamp do not establish causality.
- Missing data is not evidence of deletion. Only explicit deletion history establishes a deleted record. An unchanged stale copy accepts a known deletion without a false conflict.
- Separately created records remain distinct even if their labels match. Suggested handbook/module matching requires confirmation; labels alone never establish a common ancestor.
- Choosing merge never restores an explicitly deleted record. Concurrent edited work remains recoverable under the lifecycle rules below.
- Record references and ownership follow [ADL-014](ADL.md#adl-014). Content links confer no ownership or cascading deletion. Conflicts involving ownership, folder cycles or missing references must not be repaired by silently deleting records or clearing IDs; their detailed reconciliation remains open.

## 2. Structured field conflicts

Use Automerge's native causal history, field assignments and conflict APIs. Do not maintain parallel field-version registers, application HLCs or custom winner ordering. Task fields are `title`, `moduleId`, `category`, `status` and `deadline`.

- Capture the document version behind the edited view. Author changes from that context, then merge with the latest stored document. Background delivery must not make a save acknowledge competing values the user did not see.
- Causally later assignments supersede known ancestors. Independent assignments to different fields combine. Reordered or repeated delivery does not revive superseded values.
- Use Automerge's deterministic displayed value for concurrent assignments. It need not be the value with the latest wall-clock timestamp. Device clocks, upload time and reconnect time do not select winners.
- Read native conflict alternatives. Equal semantic values do not show a conflict indicator; distinct alternatives remain available for inspection/recovery. Use the displayed value consistently in ordinary views, including calendar deadlines.
- Show at most one small nonblocking indicator per live item with unresolved field conflicts. Opening it makes alternatives available on demand. No conflict popups, repeated alerts, per-field notifications, separate conflict inbox or forced resolution.
- Treat a deadline as one indivisible assignment: instant, originating timezone and entered date/time are never selected independently. Replace the complete value instead of mutating its nested properties separately.
- Resolving a field assigns a fresh value from the reviewed document context, including when keeping the displayed winner. It resolves the alternatives known in that context. Editing another field never resolves this field's conflict; an unseen concurrent assignment can introduce a later conflict.
- Retain native causal history needed to prevent replay from reviving superseded values. An alternative no longer being active does not authorise history deletion; see section 9.

## 3. Deletion and deliberate restoration

- Deletion takes precedence over overlapping edits regardless of device clocks. Field edits do not change lifecycle state. Keep the record deleted and quietly merge valid edits into its retained field history.
- Keep one deleted record in a basic recovery bin under its existing identity. Do not create separate edited recovery copies, edit-versus-delete warnings, review prompts or unread/dismissal state for this collision.
- A restore only undoes deletions it explicitly acknowledges. An unseen independent deletion keeps the task deleted, even if a device previously showed a successful local restoration. Lifecycle state never uses a clock winner.
- Restoration keeps the same record identity and brings back the merged record, including preserved edits and unresolved field conflicts. It does not reset fields to a frozen deletion-time snapshot or silently resolve alternatives.
- A late offline edit joins the same field history before or after restoration. Field causality still applies: an already superseded value cannot replace its descendant merely by arriving late. A genuinely concurrent value can add a conflict.
- Concurrent restorations of the same known deletions do not duplicate the record. A later deliberate deletion can delete the restored record again.
- Retain a tombstone with identity, type, lifecycle history and merged field values/history to support the bin and prevent stale devices resurrecting the record. An absent normal-view record is not a physically erased record.
- Recovery is managed by Moddue; hidden Drive app-data files and Drive trash are not the application recovery bin.

### Containers and shared files

- Deleting a container moves the container and its owned contents, recursively, into the bin. Restoring the container brings back the contents moved there by that deletion, with their existing identities and retained merged data.
- This applies to nested ownership, such as a folder's subfolders and notes, and a note's owned document. Use the domain's ownership relationships, not every reference or content link, to determine the cascade.
- Restoration reverses the container's deletion of its contents; it does not revive items independently deleted before that action or override a separate deletion that remains active under the lifecycle rules.
- A shared file stays available if it is still linked from an item outside the deleted container's contents. Deleting a container must not delete that file or its versions from the other linked items. Preserve the deleted container's file associations for restoration without duplicating the shared file.
- Apply the same quiet bin behaviour to the container and affected contents: no separate edited recovery copies or cascade notification per child. Moving to the bin is recoverable deletion, not immediate physical removal of note bodies, file bytes or sync history.
- Exact ownership mappings for ambiguous associations, concurrent moves/links and partial cross-record delivery require entity-specific protocol validation before implementation. The shared product rule above is agreed; this does not expand the first task-only increment.

## 4. Task lifecycle protocol

Use one Automerge document per task, scoped by dataset, generation and stable task identity. Its application data contains the existing task fields plus a boolean `trashed` lifecycle property. Record schema version 1 remains the pre-release application schema; Automerge's binary format is separate. Do not encode a second operation graph, lifecycle-base list, device sequence or application clock alongside the native history.

### Lifecycle projection

- Creation sets `trashed` to false. Ordinary field edits never assign this property.
- Delete assigns true from the reviewed live document context. Restore explicitly assigns false from the reviewed deleted context, even if Automerge's default displayed value is already false.
- A task is deleted if any current native conflict alternative for `trashed` is true; otherwise use its single current boolean value. This small projection gives deletion precedence without a custom lifecycle graph or timestamp winner.
- A restore supersedes the deletions it has observed. A concurrent unseen true assignment remains active and keeps the task deleted. Concurrent restores of the same deletions yield one live task; a later deletion can delete it again.
- Delete and restore assign no task content fields. Project merged field values and alternatives from the same retained document whether live or deleted. A late valid edit is quietly preserved in the same bin entry, and restoration exposes those merged values.

### Authoring, validation and persistence boundary

- Apply the captured-view rule in section 2 to edit/delete/restore commands. Ordinary edits captured while live can merge after a remote deletion; an ordinary save against a locally known deletion follows section 5.
- Automerge owns change identity, dependencies, duplicate application and causal merging. Moddue still validates document identity/scope, supported application versions, allowed fields and domain values, including conflicting alternatives. Nested deadline conflicts are rejected: supported writes assign a whole deadline, so nested alternatives must not hide invalid components. Invalid or unsupported input must not overwrite trusted state or expose an unvalidated restoration.
- Keep independent creations distinct; never combine unrelated document roots merely because labels or claimed IDs match. Scope/root acceptance and malformed-input handling need executable tests at the persistence/transport boundary.
- Persist native state, its SQL projection, pending upload work and durable request receipt atomically. Exact retries return the committed result rather than authoring another change after background edits. Detailed storage, actor handling and acknowledgement rules belong in [sync contracts](schemas/sync-contracts.md).
- Restore-with-draft remains deferred. Restore from the bin and edit afterwards as separate actions.

## 5. Outdated edit screens

- If the device knows the task is deleted at save time, explain that it was deleted and keep the draft available to copy. Ordinary Save must not restore the task or discard the draft. The user can restore through the bin, then edit normally; combined restore-with-draft is deferred.
- If deletion has not reached the device, save locally as usual. When deletion arrives, quietly keep the task deleted and merge the edit into the retained task in the bin. Do not show a collision warning or create a separate recovery copy.
- The save check and local mutation must be coordinated transactionally so a locally known deletion cannot slip between checking and saving. The form's captured Automerge context remains distinct from background state; do not silently rebase its save to acknowledge newly received history.
- Loading, save failure and interrupted confirmation retain the draft. Detailed screen layout and restart persistence of an unsaved draft are not selected by this contract.

## 6. Basic recovery bin

- Show one bin entry per deleted record, using its existing identity and retained merged values. Duplicate deliveries and concurrent deletes do not create more entries.
- Overlapping or late edits update that retained record quietly. There are no edit-versus-delete warnings, separate edited copies, recovery-review prompts or related unread/dismissal tracking.
- If an unseen deletion hides a restored record again, it returns to the bin quietly. Restoration remains explicit and follows the lifecycle rule in section 3.
- Opening the bin and choosing Restore brings back the merged record with its unresolved field conflicts. Restoration does not manufacture a new record or silently choose new field values.
- If an open edit form tries to save a task already known to be deleted, explain that it was deleted and retain the draft under section 5. This direct response to a save is distinct from an unsolicited sync warning.
- Structured-field conflicts on live tasks, sign-out warnings and unrelated error feedback retain their existing rules. Bin layout and controls remain to be designed; retention/cleanup follows section 9.

## 7. Notes and binary versions

- Merge authored note text through the selected per-document Yjs integration, never whole-document last-write-wins or an untested custom text merge. Note metadata follows structured-field rules; note lifecycle/update envelopes still require a separate contract.
- Keep Yjs garbage collection on and save explicit full encoded revisions before a source-mode switch, before a restore and at most hourly while editing. Preserve supported visual/Markdown round trips; protect a prior revision and surface unsupported conversion instead of silently losing content.
- Renaming notes or moving folders preserves stable note links and recoverable history, including through concurrent text editing.
- Source mode must preserve edits merged from another device. Its merge algorithm and note-history recovery presentation remain open. The block-diff/word-replacement candidate in [ADL-010](ADL.md#adl-010) is not selected.
- Preserve conflicting binary versions; PDF/image bytes do not use text merging. Replacing a file or explicitly re-importing an externally annotated PDF creates a new version and retains the earlier one for recovery.
- Releasing downloaded cache bytes is different from deleting an attachment. Referenced bytes may be unavailable offline; recovery/export must not claim missing content is present. Formats, byte coverage and binary storage details remain open.

## 8. Connection, replacement and account safeguards

- Connecting existing local data to existing cloud data offers three choices: **Merge and sync**, **Replace local with cloud and sync**, or **Replace cloud with local and sync**. Preview additions, matches, conflicts, meaningful counts and replacement scope before confirmation. Failed cloud retrieval is not an empty dataset. Cancel leaves local mode/data unchanged.
- Keep pre-change recovery data for merge/replacement without creating another active cloud workspace. For **Replace local with cloud**, durably preserve the existing local workspace and pending work separately before activating the cloud workspace, retaining that local recovery copy for the provisional **30 days** under section 9. It is inactive recovery data and must not sync or overwrite the selected workspace automatically.
- For **Replace cloud with local**, preserve the previous cloud workspace separately for the same provisional **30 days**. Recovery copies in either direction are inactive backups, not additional syncing workspaces.
- If a required recovery copy cannot be saved, report the failure and leave the existing workspace intact instead of proceeding with replacement. Identify any missing attachment bytes; a recovery copy is not a claim of a complete portable backup. Package format, storage location and detailed recovery UI remain open.
- Recovering a retained workspace reuses the existing previewed merge/replace choices. Do not introduce a separate automatic undo engine.
- Keep the existing workspace active until the replacement is complete. An interrupted attempt can retry safely without duplicate imports or activating partial data; report a failure when user action is needed.
- **Replace cloud with local** creates a new cloud dataset generation. **Replace local with cloud** adopts the selected cloud generation; it does not create another cloud replacement. Old-generation operations never automatically apply to a new generation. Replacing local supersedes its old outbox for publication while preserving pending work recoverably. Repeated confirmations/retries must not duplicate imports or activate a partial replacement.
- A returning device preserves local data/pending work, pauses old-generation publication and shows the same previewed three choices. Cancel keeps local data and publication paused. A confirmed merge imports accepted data into the current generation under its validated reconciliation contract; it never blindly replays the old outbox or merges foreign-generation documents. Identity mapping and generation transition still need protocol validation.
- Full replacement confirmation is tied to the reviewed cloud base. If another replacement changes that base before commit, stop, preserve local work and reopen the dialogue against the latest cloud data with fresh preview/confirmation. A read before an unconditional write does not establish race safety. An incomplete staged dataset must never become active.
- Any eventual undo must preserve later edits rather than blindly reinstalling a snapshot. **Undo merge** remains proposed: preview reversal scoped to the merge operation group and show items that cannot safely reverse automatically. Portable export/restore is also proposed, including local-only backup and clean-device recovery with referenced binaries or a clear missing-file report. Neither proposal is a selected release requirement.
- Keep each Google account's workspace, pending operations and provenance separate across account switching and disconnection. Never publish account A's work to account B implicitly.
- Sign-out attempts a final two-way sync: upload pending work and durably apply current structured data/note content, preserving conflicts. Then disconnect Drive and continue using the retained workspace locally. Report only the confirmed sync boundary; other devices may edit afterwards.
- If offline or final sync fails, offer retry/cancel or explicit disconnect using cached data, with a stale-data/unuploaded-work warning. Preserve unconfirmed work; uncertain publication is not success. Optional file downloads must distinguish locally available bytes from remote-only references.
- Retain shared identity/history for reconnecting to the same account. Detailed replacement coordination, package/attachment coverage, disconnect download choices and destructive clearing controls remain open.

## 9. Retention and cleanup boundary

Recovery provisionally lasts **30 days**, subject to review, for deleted items, alternatives, pre-change merge/replacement copies and note revisions. Expiry starting points, newly discovered old edits, storage limits and low-space behaviour remain open.

User-visible expiry is separate from safe sync-history retention. Preserve causal/deletion metadata needed to stop stale devices reviving deleted or superseded content. Validate checkpoints, rebootstrap and pruning before physical cleanup. Keep all history during protocol simulation; the provisional period never authorises tombstone removal. Define destructive clearing controls separately before implementing them.

## 10. Lifecycle acceptance scenarios

These are acceptance expectations for the Automerge replacement, not reports of completed integration. Port the behavioural scenarios to native documents; custom-core test results do not establish Automerge acceptance. Keep domain simulation separate from UI, database and transport acceptance.

| Scenario | Expected result |
|---|---|
| Delete with an unchanged stale replica | Deleted; one bin entry and no collision warning |
| Patch made before deletion, in either delivery order | Deleted; merged values retained quietly in the same bin entry |
| Delete concurrent with same-field or different-field patches | Deleted; merged edits/conflicts retained in one bin entry, without warnings or separate copies |
| Two independent deletes; restore acknowledges only one | Deleted regardless of clocks or delivery order |
| Restore acknowledges the complete deleted frontier | Live with merged fields and unresolved conflicts |
| Two concurrent restores of the same deletions | One live task with native restoration history retained |
| Late patch before/after restore delivery | Same merged result; no superseded-value revival |
| Known conflict resolved before delete/restore | Known alternatives stay resolved; unseen values may still conflict |
| Fresh or unseen independent delete after restoration | Deleted again; one bin entry, without a collision warning |
| Save from outdated form, deletion already local | Explain deletion; draft remains available to copy; restore from bin then edit normally |
| Save from outdated form, deletion not yet local | Local save accepted; later deletion hides task with edit recoverable |
| Duplicate operations or repeated bin discovery | Same merged task and one bin entry; no collision notification state |
| Native changes arrive before their dependencies | No unvalidated resurrection; apply only when dependencies are complete |
| Malformed bytes, wrong scope, invalid values or unrelated roots | Reject/preserve unsupported input without overwriting trusted state or falsely restoring |
| Restart/failed commit/ambiguous acknowledgement | Committed native state/projection/upload work/receipt survive together; failed commits leave none; exact retry does not author another change |

Container acceptance, before implementing cross-record deletion, must verify:

- Deleting a container moves its recursively owned contents into the bin; restoring it recovers the same records and relationships without duplicates.
- Items independently deleted remain deleted when the container is restored.
- A file linked from both a deleted container's contents and a surviving item stays available through the surviving link; restoring the container reuses that file.
- Cascade deletion retains recoverable content under the retention policy and produces no per-child collision warnings.

Separate UI and replacement acceptance must verify:

- Several conflicting fields on one live item produce one small indicator, with alternatives available on demand and no popup or forced resolution.
- Cloud-over-local replacement preserves a separate local recovery copy and pending work under the provisional retention policy before switching; a backup failure leaves the original workspace active.
- The inactive recovery copy never automatically republishes old local work or replaces the selected cloud workspace.

Check every delivery permutation for bounded small histories and reproducible seeded schedules for larger histories. Compare native document heads, visibility, merged fields, conflict alternatives and bin state. Assert that deletion collisions create no warnings or separate recovery copies. Include skewed/backwards clocks and duplicate/reordered delivery. Passing simulation does not establish real tab locking, database durability, Drive behaviour, UI acceptance or safe pruning.

## 11. Open decisions

- Extend app-save persistence acceptance to physical Android devices, updates and the supported browser matrix. Task creation uses the native model on fresh development databases; reset those databases instead of backfilling old task/pending rows. Native merging does not replace domain validation or durable storage.
- Restore-with-draft is deferred and does not block this increment. Revisit its interaction and operation grouping only if the feature is selected later.
- Approve the basic bin's desktop/narrow interfaces and controls. No collision-warning or separate-copy workflow is required.
- Set expiry/cleanup, storage pressure and safe stale-device rebootstrap rules before deleting any history.
- Map the agreed container/shared-file policy to each entity's ownership rules and validate concurrent moves/links and cross-record delivery before extending the task-only implementation. Container deletion/restoration and preservation of files linked elsewhere are selected behaviour, not open product choices.
- Validate replacement/reconciliation publication and identity mapping, export/recovery manifests, attachment coverage, disconnect files and destructive clearing separately. Separately retained workspaces in both replacement directions and reuse of merge/replace for recovery are selected; storage format/location and detailed recovery UI still need design.

The task-core replacement follows the focused local implementation plan. This document does not authorise implementing later subsystems.
