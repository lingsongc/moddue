# Sync contracts

Selected sync mechanics: operation envelopes, edit order, note-update transport, local tables and Drive publication. [CONFLICT.md](../CONFLICT.md) owns field/lifecycle semantics, recovery and reconciliation safeguards. The reusable task create/patch/delete/restore core, scoped metadata authoring and deterministic restart simulation are implemented separately from the app's save path. Replacement, publication and account/disconnect workflows are not implemented. Generations (§7) and Drive publication (§9) still need protocol validation; the Drive transport itself has been shown to work on Android and in the browser. The [task operation schema](task-operation.schema.json) covers all four task operation kinds in version 1; schemas for note operations, reset and recovery packages must precede their implementation. Architecture decisions and reasons are in [ADL-009](../ADL.md#adl-009); record schemas are in this folder.

Current app persistence is narrower: task creation atomically writes a task and a `pending_operations` row keyed by task ID. It has no protocol operation identity, device sequence/HLC, field/lifecycle history, generations or account partitioning. The tables in §8 are the target design. Section 12 separates deferred choices and later-stage protocol gaps from the implemented first-stage field contract.

## 1. Identities

| Identity | Meaning | Rules |
|---|---|---|
| `appDataId` | One dataset (all of a user's records) | Already in every record. One active cloud dataset per Google account. |
| `generation` | Integer bumped when a dataset is replaced (replace cloud with local, or a validated rebootstrap) | Operations from an older generation are never applied to a newer one (§7). |
| `deviceId` | Random UUID created on first launch of an installation | Generated/stored on the installation and carried in its operations; never reused after app data is cleared or the app is reinstalled. |
| `opId` | UUID of one operation | Global idempotency key: applying the same `opId` twice changes nothing. |
| `seq` | Counter per `(deviceId, appDataId, generation)`, allocated inside the local write transaction | Starts at 1; committed operations are gap-free and increasing within that stream. A missing number identifies missing stream history, not an edit in another workspace. |
| Google account | The account's stable subject ID (`sub`) | Kept outside records. Credentials, outbox and cursors are stored per account so accounts never mix. |

## 2. Operations

Every local change is one immutable operation, saved in the same SQLite transaction as the record change it describes.

```json
{
  "schemaVersion": 1,
  "opId": "00000000-0000-4000-8000-000000000002",
  "appDataId": "dataset",
  "generation": 1,
  "deviceId": "00000000-0000-4000-8000-000000000384",
  "seq": 2,
  "clock": "2026-11-22T09:15:03.120Z/2/00000000-0000-4000-8000-000000000384",
  "editedAt": "2026-11-22T09:15:03.120Z",
  "entityType": "task",
  "entityId": "task",
  "kind": "patch",
  "lifecycleBase": [
    "00000000-0000-4000-8000-000000000001"
  ],
  "fields": {
    "status": {
      "value": "done",
      "bases": [
        "00000000-0000-4000-8000-000000000001"
      ]
    }
  }
}
```

- `kind` is one of: `create` (all initial fields), `patch` (changed fields only), `delete`, `restore`, `noteUpdate` (§6).
- The pure task core decodes `create`, `patch`, `delete` and `restore` in version 1. UUID metadata is canonical lowercase; clocks use canonical UTC milliseconds, an unpadded safe-integer counter and the matching device UUID. `editedAt` also includes milliseconds. Creates contain all five mutable fields and no bases; patches use field-version bases and a nonempty captured lifecycle frontier. Delete/restore carry that frontier and required empty `fields`, with no observation metadata. Extra/invalid known fields are rejected as a unit. Other versions/types/kinds are preserved unsupported, not applied.
- Exact semantic replay ignores object-key/base ordering. A reused operation ID with different content blocks all variants and their descendants. Missing dependencies are pending; invalid field/entity/stream references, cycles and competing create identities block affected operations. Projections are recomputed so late discovery cannot leave an arrival-order winner.
- Field head selection, equal-value handling and conflict resolution follow [CONFLICT.md section 2](../CONFLICT.md#2-structured-field-conflicts).
- Commands set explicit values (`status: "done"`), never toggles or "next status", so replay is safe.
- Atomic deadline conflict semantics are owned by [CONFLICT.md section 2](../CONFLICT.md#2-structured-field-conflicts).
- `editedAt` is the device's wall time at the edit, used for display ("edited on phone, 9:15"). It is never changed by upload or reconnect time.
- Unknown `schemaVersion` values or entity types are stored untouched and not applied; the app asks for an update instead of overwriting them.
- Backward compatibility is required for supported older records/operations. Version readers and migrations must preserve their meaning. The supported version range, conversion rules and behaviour of an older app receiving a newer format remain to be specified before release; the full compatibility policy is deferred during pre-release validation.

## 3. Edit order: hybrid logical clock

`clock` is a hybrid logical clock (HLC): wall-clock milliseconds, a logical counter and the device ID. Each `(deviceId, appDataId, generation)` stream keeps its own last HLC and sequence. Accounts select isolated workspaces; they are not an additional counter scope. Local-only datasets have identities before sign-in. Switching away and back resumes the saved stream. A new dataset/generation starts its sequence at 1 and initialises its HLC from current device time; old-generation clocks and operations do not advance the new stream. Dataset reconciliation and generation activation still require the later replacement/account protocol.

### Send and receive rules

Clocks retain the existing canonical `UTC-milliseconds/counter/deviceId` encoding. Compare parsed timestamp, numeric counter, then ordinal device UUID. Sequence and logical counter are separate numbers: receiving an operation can advance the HLC but never consumes a local sequence.

For the simulation, use these deterministic transitions with explicit wall time `w` and last HLC components `(l, c)`. A fresh stream has no last HLC.

- **Local edit:** if fresh or `w > l`, emit `(w, 0)`; otherwise emit `(l, c + 1)`. Attach the local device ID. `editedAt` records actual wall time, even when behind the HLC.
- **First receipt of an eligible remote operation** with components `(r, d)`: let `t = max(w, l, r)`, omitting absent `l`. If `t` equals both `l` and `r`, use `max(c, d) + 1`; if only `l`, use `c + 1`; if only `r`, use `d + 1`; otherwise use `0`. Persist `(t, counter)` with the local device ID.
- Eligible means a supported, structurally valid operation in the active dataset/generation, without a known identity collision or invalid causal dependency. A missing dependency may remain pending while its clock is observed. Later discovery of invalid ancestry cannot undo an already committed clock observation. Exact semantic replays do not tick the HLC again. Invalid, unsupported, foreign-scope and known blocked/colliding input does not advance it. Re-evaluate a pending operation when new dependency evidence arrives; the existing field core owns causal classification.
- Reject noncanonical/unrepresentable times and unsafe-integer counters. If incrementing a clock counter or sequence would overflow `Number.MAX_SAFE_INTEGER`, stop the affected transition without committing partial state. Do not wrap, clamp or invent a later wall time. No far-future cutoff is selected; representable future clocks remain subject to the limitation below.

### Commit, restart and recovery rules

- Allocate sequence/HLC from the latest committed stream state inside the local transaction. Commit the operation, field/history changes, record projection, outbox entry and updated metadata together. Failed writes consume neither number. Tabs on one installation share the device identity and transactional allocator; tab-local caches are not authoritative.
- Commit received history, its derived state and HLC advancement together. A restart must not forget a remote operation already durably observed. Remote discovery cursor handling is a later increment.
- Restore device identity, stream metadata and pending operations on restart. Acknowledged edits survive; an uncommitted candidate is discarded. A crash after commit but before acknowledgement is resolved by looking up the original operation ID. Same semantic request returns the stored operation unchanged, including clock, sequence and bases; different content under that ID is an error. Upload retries also reuse those bytes. Retaining a request across a real UI/process restart is an integration concern, not proven by a supplied simulation request.
- Never reset an existing stream because metadata is missing, corrupt or behind retained history. Recover sequence only from demonstrably complete, unpruned local stream history; recover HLC from trustworthy retained clock observations and operations. Otherwise preserve data and stop authoring with a recoverable diagnostic. Recovered clocks must exceed retained observations on the next edit; recovery need not reproduce an unused receive-event counter exactly. Compaction/checkpoint-based recovery is deferred.
- App data clearing/reinstallation creates a new device ID. A simulated generation switch only exercises isolated stream initialisation; it does not authorise or prove a cloud replacement.

The bounded simulator retains exact remote and resulting local clock observations with observed operation IDs. This distinguishes the clock actually observed from another payload later found under a colliding ID. Its versioned JSON image is an internal validation format, not a workspace backup, network checkpoint or general corruption detector. Snapshot restore checks history, request receipts, pending IDs, local sequence coverage and observation evidence; explicit metadata repair requires the simulator's trusted complete-history premise. Repair also requires observation evidence for every retained active-scope remote operation ID, including blocked IDs: without it, a previously observed operation that became invalid later cannot be distinguished from one never observed. This may refuse a repair even when an intact snapshot with known-blocked unobserved input can still restart normally. Real persistence must validate its own durability and recovery evidence before adopting this boundary.

Result: within a dataset/generation, an edit made after a device has durably observed another eligible edit always has a larger clock, even if this device's wall time is behind. For truly concurrent edits the clock roughly follows wall time, and the device ID breaks exact ties. Ordering is total and identical on every device. HLC is not the source of causal field bases and does not replace them.

Limit: a device whose clock runs far ahead wins concurrent edits until others catch up. Concurrent field outcomes follow [CONFLICT.md section 2](../CONFLICT.md#2-structured-field-conflicts).

## 4. Structured fields and conflicts

The authoritative [field register, merge and resolution contract](../CONFLICT.md#2-structured-field-conflicts) is in CONFLICT.md. Retention is defined [there](../CONFLICT.md#9-retention-and-cleanup-boundary).

**No shared list fields.** Whole-list last-write-wins would lose additions from one device, so membership is owned by the child record.
- Each slot has a required `timetableId`; a timetable does not list its slots.
- Any future ordered list uses a sortable position field per item.

## 5. Deletion and edit-versus-delete

See [agreed deletion/restoration behaviour](../CONFLICT.md#3-deletion-and-deliberate-restoration), the [task lifecycle protocol](../CONFLICT.md#4-task-lifecycle-protocol), [outdated edit screens](../CONFLICT.md#5-outdated-edit-screens) and [basic recovery bin](../CONFLICT.md#6-basic-recovery-bin). The version 1 schema and runtime decoder support all four task kinds; the pure core validates lifecycle ancestry and derives live/bin state. Storage, transport and recovery UI remain unimplemented.

## 6. Note bodies (Yjs)

- Each note document has its own Yjs document, so a note's merge history does not grow with other notes.
- Every local Yjs update is saved in SQLite in the same transaction as a `noteUpdate` operation that carries the update bytes (base64) and the document ID. Updates are applied in any order and any number of times; Yjs merges them.
- Large updates (for example pasting a long text) are split, or published as their own file referenced from the batch, so batches stay bounded.
- Revision triggers and recovery behaviour are owned by [CONFLICT.md section 7](../CONFLICT.md#7-notes-and-binary-versions).
- Locally, a background step replaces many stored updates for a document with one merged state. This is safe because merged and unmerged updates produce the same document.

## 7. Replacement and generations

The authoritative [connection, generation replacement, account isolation and disconnect safeguards](../CONFLICT.md#8-connection-replacement-and-account-safeguards) are in CONFLICT.md. They remain unimplemented; publication, identity translation and generation activation still require protocol validation. Sequence/HLC stream initialisation is defined in section 3; this does not establish replacement safety. The publication outline uses a small dataset descriptor file to identify the active cloud generation; descriptor/base-check/activation semantics remain unvalidated.

## 8. Local tables (SQLite)

| Table | Contents | Written in the same transaction as |
|---|---|---|
| Record tables (`tasks`, …) | Current values for screens to read | The operation that changed them |
| `operations` | Retained operations and collision evidence keyed by `opId`, with semantic replay validation under [CONFLICT.md](../CONFLICT.md#4-task-lifecycle-protocol) | Received history and derived state |
| `field_versions` | Register versions per entity/field (§4) | Its operation |
| `outbox` | Local operations not yet confirmed published | The local edit |
| `note_updates` / `note_revisions` | Yjs updates and saved revisions | The `noteUpdate` operation / revision request |
| `sync_state` | Account-partitioned discovery cursor; separate logical entries per `(deviceId, appDataId, generation)` for last HLC and sequence | Cursor with its durable remote page; stream metadata with the local mutation or received history it covers |

Applying a remote page inserts its operations, updates records and registers, and then advances the cursor, all in one transaction. A crash part-way replays the page safely, and the cursor never skips unapplied data.

## 9. Drive publication (outline)

- Location: the hidden app-data folder (`drive.appdata` scope).
- A batch file holds a bounded list of one device's operations in `seq` order, with a durable `batchId`. File names are descriptive only; queries use `appProperties` (`appDataId`, `generation`, `deviceId`).
- Discovery uses the Drive Changes API on the app-data space with a persisted page token. A retried upload that creates a duplicate file is harmless because operations are deduplicated by `opId`.
- Checkpoints (merged state for faster first sync) are caches; devices rebuild from operations if a checkpoint is missing or doubtful.
- **Layout:** one operation stream for records and note updates, plus per-note snapshots, rather than separate files per note. Measure first-sync time on a new device, and move note updates into per-note files if it is too slow; the operation format stays the same either way.

The Drive spike proved the basic calls (app-data upload, download, listing and Changes discovery with pagination); the protocol properties above still need validation.

## 10. How the acceptance cases map

| Case | Covered by |
|---|---|
| Two devices add different records | Separate `create` operations |
| Complete on one device, edit deadline on another | Separate field registers |
| Both change the same deadline | [Field conflict contract](../CONFLICT.md#2-structured-field-conflicts) |
| Three devices from different bases | Heads computed from the set of versions, independent of order |
| Note edited offline on two devices | [Note recovery contract](../CONFLICT.md#7-notes-and-binary-versions) |
| Delete versus edit | [Lifecycle acceptance scenarios](../CONFLICT.md#10-lifecycle-acceptance-scenarios) |
| Retried upload | `opId` idempotency |
| Crash before upload | Operation and outbox row saved with the edit |
| Crash during remote apply | Page and cursor in one transaction |
| Two tabs on one device | `seq` and clock allocated inside the write transaction |
| Clocks days apart | Section 3 and [field conflict contract](../CONFLICT.md#2-structured-field-conflicts) |
| Old device after format upgrade | Unknown versions stored, not applied |

## 11. Retention

The authoritative [recovery retention and cleanup boundary](../CONFLICT.md#9-retention-and-cleanup-boundary), including provisional/open decisions, is in CONFLICT.md.

## 12. Open decisions and validation gaps

Product-level conflict/recovery guarantees and proposal status are owned by [CONFLICT.md](../CONFLICT.md). Envelope and ordering mechanics are stated in sections 2 and 3. Recommendations below remain proposals. Start with a task-only model; the model must not silently settle open questions.

### First-stage simulation status

The task-only create/patch/delete/restore simulation is implemented and tested; production integration remains separate. Conflict resolution, merge/deletion behaviour, replacement/reconfirmation, account isolation and disconnect outcomes are selected. The protocol details below still need explicit specification and executable validation; this readiness statement is not evidence that the protocol works.

Keep the first model independent of SQLite, Google credentials, UI and cleanup. Android storage checks remain required before persistence integration changes, but do not block this pure model. Carry deferred choices as explicit boundaries rather than silently selecting them.

### User decisions that can remain open during the task simulation

- The supported backward-compatibility range and upgrade policy. Compatibility is required; exact version conversions and handling of future formats must be specified before release. Preserving unknown payloads remains required; pausing publication is an unselected option.
- Recovery/lifecycle open decisions are tracked in [CONFLICT.md section 11](../CONFLICT.md#11-open-decisions).
- Production Google credential persistence/renewal and the permitted hosting/server boundary. The retained token spike is not a selected production sign-in solution.
- Note source-mode/history open decisions are tracked in [CONFLICT.md section 7](../CONFLICT.md#7-notes-and-binary-versions).
- Replacement/export/disconnect open boundaries are tracked in [CONFLICT.md section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards).

Identity mapping after replacement and confirmed handbook/module matching still need protocol specification and validation under [CONFLICT.md section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards).

### Protocol details to specify and test

These require engineering work; user approval of a desired outcome does not prove an algorithm safe.

1. **Envelopes and validation:** define JSON Schemas for each operation kind, lifecycle bases, reset descriptors, batches, checkpoints and recovery manifests. Specify valid field paths/types, payload bounds, missing dependencies, duplicate IDs with different contents, malformed causal graphs and quarantine. Never silently ignore conflicting bytes solely because an `opId` already exists.
2. **Metadata authoring and restart validation:** sequence/HLC scope and restart rules are selected in §3. Validate allocation, receive eligibility, rollback, far-future values, ties, overflow, retries, stream isolation and recovery using a serialized durable simulation. Actual SQLite transactions, multi-tab locking and account/replacement integration remain separate validation gaps.
3. **Field causality:** validate [CONFLICT.md section 2](../CONFLICT.md#2-structured-field-conflicts) against the field core; causal retention remains separate from active alternatives.
4. **Lifecycle causality:** the pure task core implements the [task lifecycle protocol](../CONFLICT.md#4-task-lifecycle-protocol); its bounded tests exercise the [required scenarios](../CONFLICT.md#10-lifecycle-acceptance-scenarios).
5. **Replacement publication:** specify replacement identity, base, snapshot/content coverage, staging and atomic activation; validate the safeguards in [CONFLICT.md section 8](../CONFLICT.md#8-connection-replacement-and-account-safeguards) against actual transport capabilities.
6. **Bootstrap/discovery:** define how a fresh client combines listings, checkpoints and a change cursor without missing a concurrent upload; how expired cursors rebootstrap; and how paginated changes handle missing, updated or deleted batch files. Distinguish received, validated, durably applied and confirmed-published work.
7. **Durability and compaction:** commit local sequence/clock, operation, materialized record and outbox together; commit remote durable progress consistently. Preserve unpublished note updates when merging local Yjs storage. Prove checkpoint coverage and stale-device handling before deleting history; define a safe stop/retry path for low storage.
8. **Cross-record invariants:** specify ownership/cycle/missing-reference reconciliation under [CONFLICT.md section 1](../CONFLICT.md#1-identity-and-history-aware-merge) before extending per-field convergence to a domain graph.

### Next validation slices

The core covers task create/patch/delete/restore decoding, causal field/lifecycle heads, merged bin values, known-conflict edits, equal-value heads, replay/collision handling, missing/invalid dependencies and three-replica delivery schedules. It is not connected to SQLite, Drive or UI.

Metadata authoring/restart now has a pure implementation and bounded serialized-store tests, including 24 recipient delivery orders and seeds 1–20 with 30 edits each. Atomic image replacement and serialized writers remain assumptions, not platform acceptance. Task lifecycle tests additionally cover two sets of 24 delivery orders and seeds 1–20 with 30 lifecycle/edit actions each. Continue with replacement/reconnection, then publication/discovery/account/disconnect simulation in independently reviewable increments. Define each stage's contracts before implementing it. The simulated replacement commit mechanism must be identified as an assumption and validated against real transport capabilities before integration. Integrate with transactional SQLite only once the model's applicable invariants pass, then validate the protocol through Drive. Note-body/attachment acceptance and safe pruning remain separate; passing field/metadata tests does not complete M04.
