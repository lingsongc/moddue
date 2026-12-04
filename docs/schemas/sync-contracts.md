# Sync contracts

Selected direction: Automerge owns structured-record causal history and merging; SQLite stores native state and query projections; Google Drive remains the optional transport. [CONFLICT.md](../CONFLICT.md) owns all conflict, deletion/restoration, recovery and replacement behaviour. Reasons and technology boundaries are in [ADL-009](../ADL.md#adl-009).

The native task core and SQLite boundary in `src/sync` serve app task creation and live counts. App saves atomically commit native state, its SQL view, a pending upload candidate and a retry receipt. A controlled task-only manual transport in `src/sync/drive` implements immutable publication and durable discovery/application; see its [contract](drive-task-transport.md). It is not enabled in ordinary app builds. Domain/file-backed Node, browser OPFS, Android persistence and live Google checks are separate acceptance boundaries. Automerge 3.5.0 is installed; production account connection and automatic sync remain unimplemented.

## 1. Identities

| Identity | Meaning and boundary |
|---|---|
| `appDataId` | Stable dataset identity across its records; one active cloud dataset per Google account. |
| `generation` | Replacement epoch; never merge old-generation documents automatically into the active generation. |
| Record identity | `(appDataId, generation, entityType, entityId)` scopes each native document and SQL projection. Labels never establish identity. |
| Automerge actor/change identity | Library-managed causal identity, not a Google account or installation identifier. Independent writers must not reuse an actor concurrently. |
| Local request ID | Stable key for one user mutation and its durable receipt; not a replacement for native change identity. |
| Google account | Stable account subject (`sub`); partitions credentials, workspaces, pending uploads and discovery cursors. |

Use library-generated fresh actors for independent writable document instances, including edits based on older captured views. Do not invent a durable actor sequence allocator or derive actors from task/device IDs. Test concurrent connections/tabs and restore/reopen; loading the same stored bytes must not create colliding writable actors.

## 2. Documents and mutations

Start with one native Automerge document per task. Its application data holds the task record fields and boolean `trashed` property under [CONFLICT.md section 4](../CONFLICT.md#4-task-lifecycle-protocol). Application schema version 1 remains pre-release; changing the merge engine does not itself increment it. Native document encoding and any future transport envelope have separate compatibility requirements.

- Use native `change`, `merge`, `save`, `load` and conflict APIs. Do not wrap them in the custom operation envelope, field-base lists or lifecycle graph.
- Capture the actual document behind the form. An edit is authored on that captured version and merged into current state; it must not silently resolve values delivered in the background.
- Assign explicit values, never replayable toggles. Deadline writes replace the complete domain value. Keep identity/scope immutable and validate domain values, including native conflict alternatives, at the boundary.
- Loading native bytes does not validate Moddue's application model. Bound input size; reject corrupt/invalid input before replacing trusted state. Preserve unsupported versions for recovery/update rather than treating them as empty or compatible data. Exact limits and compatibility range remain open before transport/release.
- Independently created document roots do not become the same record because IDs or labels happen to match. Check accepted document provenance and scope; quarantine incompatible histories rather than combining them arbitrarily.
- An exact local request retry returns its stored receipt even if other edits arrived meanwhile. Reuse of a request ID with different intent/context is an error. Never re-author a committed request on the latest document.

## 3. Native causality and restart

Automerge's change graph determines causal succession, duplicate application and concurrent alternatives. Its deterministic winner replaces application HLC ordering. Wall-clock timestamps may describe edits but must not select a winner or establish causality. No application device sequence, logical clock, clock-repair ledger or custom field-history store is retained in the target task core.

Prepare a mutation against its captured context, then transact against the latest committed document. Serialize local read/merge/write through the SQL wrapper and the platform's database locking. Commit native state, derived values, upload marker and request receipt together; acknowledge only after commit. A failed transaction leaves the previous state intact. After ambiguous success, look up the original request receipt before lifecycle checks or new authoring. Retaining the request ID/context across a real form/process restart is an app integration responsibility.

Remote application similarly commits validated native state and its projection before advancing durable discovery progress. Receiving a page twice is harmless. Never advance a cursor past data that is not durably accepted or durably classified as unsupported/invalid; failures remain retryable and must not silently drop records.

## 4. Structured fields and conflicts

See the authoritative [structured-field contract](../CONFLICT.md#2-structured-field-conflicts). Child records own membership: for example a slot has `timetableId`, rather than a timetable overwriting a shared slot-ID list. A future ordered list uses a per-item position; its reconciliation requires a separate contract.

## 5. Deletion and edit-versus-delete

See [deletion/restoration](../CONFLICT.md#3-deletion-and-deliberate-restoration), the [native task lifecycle projection](../CONFLICT.md#4-task-lifecycle-protocol), [outdated screens](../CONFLICT.md#5-outdated-edit-screens) and the [bin](../CONFLICT.md#6-basic-recovery-bin). Automerge merging plus that small projection replaces custom lifecycle operations. Storage/transport tests must verify it; library convergence alone does not establish correct app behaviour.

## 6. Note bodies (Yjs)

Notes retain Tiptap/Yjs under [ADL-010](../ADL.md#adl-010); selecting Automerge for structured records does not select a second text engine. Store each note's Yjs updates/state and pending upload atomically in SQLite. Preserve unpublished updates during local consolidation. Revision and binary recovery rules remain in [CONFLICT.md section 7](../CONFLICT.md#7-notes-and-binary-versions). Specify bounded note-update transport separately before implementation; do not retain custom task envelopes just to carry Yjs bytes.

## 7. Replacement and generations

[CONFLICT.md section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards) owns connection, replacement, recovery copies, account isolation and disconnect rules. Automerge does not implement them. Keep generation selection outside native merging. The store requires `merge(taskId, bytes, sourceScope)`: native task fields do not contain generation, so the caller must supply verified dataset/generation scope. A mismatch is rejected before writing; transport envelope verification remains separate. Replacement still needs staged data, durable backups and a validated race-safe activation protocol. Native document heads are not a workspace replacement lock or proof that Drive publication is complete.

## 8. Local tables (SQLite)

Task storage uses `sync_task_documents`, `sync_task_views`, `sync_task_uploads` and `sync_task_receipts`. Fresh app migrations and the isolated injected store share their table declarations. `app_data` persists the active local scope, initially generation 1. Development databases require an explicit reset, with no backfill or automatic deletion. `task_save_confirmations` separately acknowledges app-visible committed-save notices; it never acknowledges upload work. Broader sync/note tables remain target responsibilities:

| Storage | Contents | Atomic boundary |
|---|---|---|
| Native documents | Serialized Automerge state, scoped identity and format metadata | Native state, SQL projection and pending upload together |
| SQL views (`sync_task_views` for tasks) | Derived values, deleted state and conflict summary for local queries | Rebuilt from the same committed document |
| Pending uploads | Latest durable upload candidate/head token per record, or immutable publication payload | Saved with local mutation; acknowledgement removes only the matching candidate |
| Mutation receipts | Request ID, original intent/context fingerprint and committed result | Saved with the user mutation; mismatched request reuse is rejected |
| Sync state | Account/workspace/generation-partitioned discovery and publication progress | Cursor with its durable received page |
| Note updates/revisions | Separate Yjs content and explicit revisions | Update/revision and its pending work |

The task store uses base64 TEXT native snapshots to reuse the scalar SQL interface unchanged. No BLOB API is required. SQL projections are rebuildable read models, never an independent merge source.

Coalescing pending snapshots must not drop newer work: if upload A completes after local save B, acknowledging A leaves B pending. Lost acknowledgements can safely resend native state. Persist publication payloads/identities before attempting uploads when a transport envelope requires them.

## 9. Drive publication (outline)

The [manual task transport](drive-task-transport.md) implements a bounded subset using immutable full snapshots and the [v1 envelope](task-snapshot.schema.json). It retains pre-generated file IDs and exact bytes before upload, verifies ambiguous creates and commits matching-token acknowledgement with publication success. Its durable inbox/page index keeps remote application restart-safe; received-only state does not queue an upload. Broader requirements below still govern later transport expansion.

- Keep the hidden app-data folder and `drive.appdata` scope. Drive transports native Automerge snapshots/changes plus separately referenced note/file content; it does not merge them.
- Prefer immutable, bounded upload objects so concurrent devices do not overwrite each other's only copy. Do not substitute one mutable last-writer-wins file per task for causal history.
- Use scoped metadata to discover the right account/dataset/generation. Duplicate upload files must be harmless through native change identity and validated document scope.
- The Drive Changes API and durable page tokens remain the discovery direction. Specify initial listing/cursor races, expired tokens, pagination and missing/deleted objects before implementation.
- Checkpoints speed bootstrap; they must have validated history coverage. Snapshot/change packaging, publication acknowledgement, size bounds and checkpoint fallback require a focused transport design. Do not prune history on the strength of a successful upload alone.

The retained Drive spike proves basic API calls, not this protocol. Automerge's peer sync API is not itself a durable Drive mailbox; choose a concrete file exchange format and test it before integration.

## 10. Acceptance boundaries

The native task core must pass [CONFLICT.md's lifecycle scenarios](../CONFLICT.md#10-lifecycle-acceptance-scenarios), independent-field/same-field merge, equal-value alternatives, explicit resolution, captured-view editing, duplicate/reordered delivery and clock-skew tests. Use native save/load between steps where restart matters.

SQLite acceptance additionally covers atomic rollback, reopen/process interruption, exact request retry after intervening changes, stale upload acknowledgements and concurrent writers. Browser OPFS and Android durability/bundling need their own checks. The Node spike does not pass them by implication.

Drive acceptance additionally covers partial/duplicate uploads, reordered discovery, revoked access, offline/reconnect, account isolation, replacement races and a stale generation returning. Neither pure merge tests nor a successful API upload establishes end-to-end acceptance.

## 11. Retention

See [CONFLICT.md's retention boundary](../CONFLICT.md#9-retention-and-cleanup-boundary). Native serialization is not permission to discard causal history. Keep full history until checkpoint, rebootstrap and stale-device pruning rules are validated.

## 12. Open decisions and validation gaps

The implemented replacement is task-only and preserves captured-view authoring and durable request receipts. Note bodies, containers, replacement and general repository frameworks remain outside this increment.

App task creation uses a stable create-request ID and preserves creation time in receipt intent. Startup recovers confirmation of committed creates from receipts, without re-authoring or resubmitting work. Unsent draft recovery is outside this increment. Captured contexts for future edit screens still need app integration. Browser/Android WASM, concurrent-tab and persistence checks are bounded evidence, with physical-device storage pressure, update retention and the wider compatibility matrix still open. Development databases are reset rather than backfilled.

The controlled manual transport has a versioned task envelope, bootstrap/discovery, durable publication acknowledgement, account/scope fences and malformed-input classification. Live Google, cross-device and revoked-access acceptance must be recorded separately from its fake-transport tests. Before production account connection, specify race-safe dataset initialization, release compatibility/resource isolation and replacement activation. User choices still open include production credential renewal/hosting, recovery package storage/coverage, expiry/pruning and note source mode; their owning documents remain [ADL open decisions](../ADL.md#open-decisions) and [CONFLICT.md](../CONFLICT.md#11-open-decisions).
