# Conflict, deletion and recovery contracts

This is the authoritative reference for conflict management, history-aware merge, deletion, restoration, the basic recovery bin and retention. Other documents link here rather than restating these rules. Transport, clock allocation, durable restart and publication mechanics remain in [sync contracts](schemas/sync-contracts.md); architecture choices and their reasons remain in the [ADL](ADL.md).

## Status and scope

The product rules below are agreed unless explicitly marked provisional, proposed or open. The task create/patch/delete/restore core and metadata/restart simulator exist in `src/sync`, separately from app saves. Task lifecycle, merged bin values and retry/restart behaviour have bounded pure-core validation. Recovery screens, SQLite/Drive integration, container cascades, replacement, production account workflows and note sync are not implemented.

The conflict, deletion and recovery policy applies across Moddue records, including handbooks, modules, notebooks, folders, tasks, notes and files. Entity-specific content handling still follows section 7. Tasks are the first implementation/validation target, not the limit of the shared policy.

The implemented task lifecycle simulation covers tasks in one dataset/generation, using the reusable pure core. It excludes SQLite/Drive integration, screens, note bodies, attachment bytes, cross-record cascading deletion and cleanup. The [task operation schema](schemas/task-operation.schema.json) remains version 1 and covers create, patch, delete and restore. Bounded simulation evidence is recorded in the local delivery plan; real storage/transport acceptance remains separate.

## Interaction principle

Handle routine collisions automatically, preserve recoverable data and report problems when the user can usefully act. Same-field conflicts use a small item indicator; deletion collisions stay quiet. Failed saves and destructive workspace choices still need clear feedback. Recovery history is available on demand, without reporting every sync event.

## 1. Identity and history-aware merge

- Merge records by stable identity and causal history. A causally later change supersedes an unchanged ancestor; independent changes combine. Upload time, reconnect time and a larger wall-clock timestamp do not establish causality.
- Missing data is not evidence of deletion. Only explicit deletion history establishes a deleted record. An unchanged stale copy accepts a known deletion without a false conflict.
- Separately created records remain distinct even if their labels match. Suggested handbook/module matching requires confirmation; labels alone never establish a common ancestor.
- Choosing merge never restores an explicitly deleted record. Concurrent edited work remains recoverable under the lifecycle rules below.
- Record references and ownership follow [ADL-014](ADL.md#adl-014). Content links confer no ownership or cascading deletion. Conflicts involving ownership, folder cycles or missing references must not be repaired by silently deleting records or clearing IDs; their detailed reconciliation remains open.

## 2. Structured field conflicts

Each structured field is a multi-value register. A version contains `{opId, clock, value, bases}`. Task fields are `title`, `moduleId`, `category`, `status` and `deadline`.

- A field's `bases` identify the versions acknowledged by the edited view when the user makes the change. These bases are immutable after authoring. Background delivery cannot retrospectively acknowledge alternatives the user did not see.
- A head is a version not superseded through the transitive field-base graph by another applicable version. Compute heads from history, independently of delivery order; a late ancestor cannot revive a superseded value.
- One head supplies the value. Multiple heads with equal semantic values retain every head ID without a conflict indicator. Multiple distinct values are a conflict.
- Among concurrent heads, display the largest parsed HLC tuple: timestamp, numeric counter, ordinal device UUID, then ordinal operation UUID as a defensive final tie-break. Exact clock encoding and allocation are in [sync contracts §3](schemas/sync-contracts.md#3-edit-order-hybrid-logical-clock). A fast device clock can win a concurrent comparison; it cannot erase alternatives or override causal supersession.
- Use the displayed value consistently in ordinary views, including calendar deadlines. Retain distinct losing values for inspection/recovery. Show at most one small nonblocking indicator per live item with unresolved field conflicts, even if several fields conflict.
- Opening the indicator makes alternatives available on demand. Do not show conflict popups, repeated alerts, per-field notifications or a separate conflict inbox, and never require resolution before the user can continue using the item. The selected value remains usable while the indicator is present.
- Different fields have separate registers. Changes to different fields combine without a field conflict.
- A deadline is one indivisible value: instant, originating timezone and entered date/time are never selected independently.
- Editing a conflicted field from a view that knows its competing heads bases the new value on all those heads. It supersedes them and clears that known conflict. Keeping the displayed winner or selecting an alternative also creates a fresh value based on those heads.
- Editing another field never resolves this field's conflict. An unseen concurrent value can introduce a later conflict, even after an explicit resolution.
- Superseded values need not remain active alternatives. This does not authorise deleting the causal history needed to prevent replay from reviving them; see §9.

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

This contract defines task operation payloads and causal validation in the pure core. It does not define container/note/file operation formats or establish production persistence/transport guarantees.

### Operation payloads and dependencies

Retain the common immutable operation envelope in [sync contracts §2](schemas/sync-contracts.md#2-operations). The entity identity is `(appDataId, generation, entityType, entityId)`; device streams remain separately scoped as described there.

| Kind | `lifecycleBase` | Field payload |
|---|---|---|
| `create` | Empty | Every initial task field, each with empty field bases |
| `patch` | Lifecycle heads acknowledged by the edited view; its captured state must be live | One or more explicit field values and their field bases |
| `delete` | All lifecycle heads in the deletion command's reviewed live state | Required `fields: {}`; no field writes or observed-field snapshot |
| `restore` | All lifecycle heads in the reviewed deleted state, including at least one delete | Required `fields: {}`; restoration derives fields from retained history |

Delete and restore carry lifecycle references only. Neither needs an observed-field snapshot or a general observed-operation frontier. Pre-delete and concurrent edits receive the same quiet treatment: retain and merge valid field operations while lifecycle state controls visibility.

All base collections are unordered sets with unique canonical operation UUIDs; order is not semantic. References must resolve to the same entity/dataset/generation and a single create root. Field references must name operations that write that field. Lifecycle references must name create/delete/restore operations, never patches. Nonempty lifecycle bases must be a frontier: no listed base is an ancestor of another listed base. They must also equal the lifecycle heads reachable in the command's complete captured dependency ancestry, including lifecycle knowledge reached through field references. A patch cannot reference a field version after a restore while naming only the original create. Validate this closure consistency once dependencies are complete; do not infer omitted knowledge merely from operations elsewhere on the receiving device.

An operation depends on its lifecycle bases and any written fields' bases. Follow these edges transitively for validation and field supersession. There is no additional pre-delete-versus-concurrent classification for warnings or recovery copies. Device-wide observation for clock advancement remains distinct from the record/view history acknowledged by a command.

### Lifecycle projection

For each complete, valid entity history:

1. Lifecycle nodes are create, delete and restore. A lifecycle node supersedes its lifecycle ancestors through `lifecycleBase`; patches never supersede lifecycle nodes.
2. Lifecycle heads are nodes with no lifecycle descendant. If any head is a delete, the record is deleted. Otherwise it is live. Concurrent restores can remain heads together without conflict or duplication.
3. A restore consumes the reviewed frontier, including its known delete heads and any concurrent restore heads. It cannot consume an unseen deletion. A delete consumes a reviewed live frontier; another device's independent delete remains a separate head until a deliberate restore acknowledges it.
4. Concurrent deletes are all retained. Restoring just one branch leaves another delete head active; restoring all current delete heads makes the record live unless another deletion is later discovered.
5. Derive field values over all applicable create/patch operations using §2 regardless of visibility. Delete/restore operations contribute no field values. The deleted record's recovery view and its later restored view use this same merged projection.

### Field merging while deleted

Apply the same valid field operations and field conflict rules whether the task is live or deleted. Deletion only hides the task from normal views. Keep merged values and unresolved alternatives with that one task in the bin; do not create another record or notification when a late edit arrives. Ordinary field-conflict presentation resumes if the task is deliberately restored with unresolved field conflicts.

A stale patch captured from a live state remains valid even if deletion reaches the receiving device first. A patch authored against a known deleted state is not an ordinary save; it requires an explicit restoration action. Field and lifecycle dependencies still need validation, but the system does not need to establish whether an edit was included before deletion to decide how to notify the user.

### Validation, incomplete history and replay

- Reuse existing canonical envelope, field/domain, exact-replay and identity-collision validation. Same operation ID and semantic content is a replay; different content under one ID blocks all variants and dependent operations. Never accept the first arrival as an arbitrary winner.
- Reject self-bases, duplicate bases, causal cycles, wrong entity/generation/field references, incompatible create roots, field writes on lifecycle operations, and payload keys not allowed for a supported kind. Validate the combined dependency graph as well as the lifecycle-only graph.
- Validate command state against its captured ancestry. Delete requires a live lifecycle frontier; restore requires a deleted frontier; ordinary patch requires a live captured lifecycle frontier. Do not reject an otherwise valid stale patch solely because the receiver now knows another deletion.
- Missing dependencies stay pending. Pending or blocked operations cannot supersede accepted heads, expose an unvalidated restore or discard recovery data. Expose incomplete/untrusted diagnostics rather than claiming final visibility or complete sync. Recompute dependent state when missing or conflicting ancestry arrives, including invalidity discovered late.
- Local authoring captures bases once. A failed write consumes no sequence; an ambiguous-success retry reuses the same operation identity, payload and bases. Commit lifecycle history, field history/projection, the bin state, outbox and allocator metadata together under the existing transactional contract.
- Restore-with-draft is deferred. The task lifecycle increment supports ordinary restoration from the bin and subsequent editing as separate actions; it does not introduce a combined restore/edit operation group or grouped request/retry protocol.

### Approaches and review boundary

The agreed product approach is deletion taking precedence, deliberate restoration and merged recovery. Timestamp-based lifecycle selection cannot satisfy an unseen deletion taking precedence; frozen-snapshot restoration cannot satisfy merged recovery.

Use the existing field bases and lifecycle references, with no added observation metadata for distinguishing pre-delete edits from concurrent edits. Both stay quietly preserved in the same deleted task. Version 1 decoding and runtime lifecycle validation implement this contract. Restore-with-draft grouping is outside the selected increment.

## 5. Outdated edit screens

- If the device knows the task is deleted at save time, explain that it was deleted and keep the draft available to copy. Ordinary Save must not restore the task or discard the draft. The user can restore through the bin, then edit normally; combined restore-with-draft is deferred.
- If deletion has not reached the device, save locally as usual. When deletion arrives, quietly keep the task deleted and merge the edit into the retained task in the bin. Do not show a collision warning or create a separate recovery copy.
- The save check and local mutation must be coordinated transactionally so a locally known deletion cannot slip between checking and saving. The form's field/lifecycle knowledge remains distinct from background state; do not silently rewrite its bases to acknowledge newly received history.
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
- If the required local recovery copy cannot be saved, report the failure and leave the original local workspace intact instead of proceeding with replacement. Identify any missing attachment bytes; this copy is not a claim of a complete portable backup. Recovery package format, storage location and the workflow for recovering from it remain open.
- **Replace cloud with local** creates a new cloud dataset generation. **Replace local with cloud** adopts the selected cloud generation; it does not create another cloud replacement. Old-generation operations never automatically apply to a new generation. Replacing local supersedes its old outbox for publication while preserving pending work recoverably. Repeated confirmations/retries must not duplicate imports or activate a partial replacement.
- A returning device preserves local data/pending work, pauses old-generation publication and shows the same previewed three choices. Cancel keeps local data and publication paused. A confirmed merge translates accepted changes into valid current-generation operations; it never blindly replays the old outbox. Identity mapping and generation transition still need protocol validation.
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

These are required expectations for the proposed task increment, not reports of executed tests. Extend the existing field/restart suites, keeping domain simulation separate from UI, database and transport acceptance.

| Scenario | Expected result |
|---|---|
| Delete with an unchanged stale replica | Deleted; one bin entry and no collision warning |
| Patch made before deletion, in either delivery order | Deleted; merged values retained quietly in the same bin entry |
| Delete concurrent with same-field or different-field patches | Deleted; merged edits/conflicts retained in one bin entry, without warnings or separate copies |
| Two independent deletes; restore acknowledges only one | Deleted regardless of clocks or delivery order |
| Restore acknowledges the complete deleted frontier | Live with merged fields and unresolved conflicts |
| Two concurrent restores of the same deletions | One live task with both lifecycle heads retained |
| Late patch before/after restore delivery | Same merged result; no superseded-value revival |
| Known conflict resolved before delete/restore | Known alternatives stay resolved; unseen values may still conflict |
| Fresh or unseen independent delete after restoration | Deleted again; one bin entry, without a collision warning |
| Save from outdated form, deletion already local | Explain deletion; draft remains available to copy; restore from bin then edit normally |
| Save from outdated form, deletion not yet local | Local save accepted; later deletion hides task with edit recoverable |
| Duplicate operations or repeated bin discovery | Same merged task and one bin entry; no collision notification state |
| Restore arrives before its delete/create dependencies | Pending; no unvalidated resurrection |
| Cycles, wrong references, incompatible roots or ID collisions discovered late | Consistent pending/blocked diagnostics and recomputation; no trusted false restoration |
| Restart/failed commit/ambiguous acknowledgement | Saved lifecycle/recovery work survives; failed writes consume no allocator state; retry identities unchanged |

Container acceptance, before implementing cross-record deletion, must verify:

- Deleting a container moves its recursively owned contents into the bin; restoring it recovers the same records and relationships without duplicates.
- Items independently deleted remain deleted when the container is restored.
- A file linked from both a deleted container's contents and a surviving item stays available through the surviving link; restoring the container reuses that file.
- Cascade deletion retains recoverable content under the retention policy and produces no per-child collision warnings.

Separate UI and replacement acceptance must verify:

- Several conflicting fields on one live item produce one small indicator, with alternatives available on demand and no popup or forced resolution.
- Cloud-over-local replacement preserves a separate local recovery copy and pending work under the provisional retention policy before switching; a backup failure leaves the original workspace active.
- The inactive recovery copy never automatically republishes old local work or replaces the selected cloud workspace.

Check every delivery permutation for bounded small histories and reproducible seeded schedules for larger histories. Compare lifecycle heads, visibility, merged fields, conflict alternatives, bin state and pending/blocked classifications. Assert that deletion collisions create no warnings or separate recovery copies. Include skewed/backwards clocks and duplicate/reordered delivery. Passing simulation does not establish real tab locking, database durability, Drive behaviour, UI acceptance or safe pruning.

## 11. Open decisions

- Task lifecycle payloads and runtime graph validation are implemented in version 1. Production persistence and transport must validate the same contract before integration.
- Restore-with-draft is deferred and does not block this increment. Revisit its interaction and operation grouping only if the feature is selected later.
- Approve the basic bin's desktop/narrow interfaces and controls. No collision-warning or separate-copy workflow is required.
- Set expiry/cleanup, storage pressure and safe stale-device rebootstrap rules before deleting any history.
- Map the agreed container/shared-file policy to each entity's ownership rules and validate concurrent moves/links and cross-record delivery before extending the task-only implementation. Container deletion/restoration and preservation of files linked elsewhere are selected behaviour, not open product choices.
- Validate replacement/reconciliation publication and identity mapping, export/recovery manifests, attachment coverage, disconnect files and destructive clearing separately. The separately retained local workspace after cloud-over-local replacement is selected; its storage format/location and recovery workflow still need design.

The pure task lifecycle increment follows the focused local implementation plan. This document does not authorise implementing later subsystems.
