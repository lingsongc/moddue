# Sync contracts

Selected sync design: operations, edit order, field conflicts, deletion recovery, note-body updates, local tables and Drive publication. The reusable task create/patch field core, scoped metadata authoring and deterministic restart simulation are implemented separately from the app's save path. Deletion/restoration, replacement, publication and account/disconnect workflows are not implemented. Generations (§7) and Drive publication (§9) still need protocol validation; the Drive transport itself has been shown to work on Android and in the browser. The [task operation schema](task-operation.schema.json) covers first-stage create/patch envelopes; schemas for later operation kinds/reset and recovery must precede their implementation. It builds on the sync rules in [ADL-009](../ADL.md#adl-009) and the record schemas in this folder.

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
- The implemented first stage decodes only `create` and `patch` for tasks. UUID metadata is canonical lowercase; clocks use canonical UTC milliseconds, an unpadded safe-integer counter and the matching device UUID. `editedAt` also includes milliseconds. Creates contain all five mutable fields and no bases; a first-stage patch names its create in `lifecycleBase` and uses field-version bases. Extra/invalid known fields are rejected as a unit. Other versions/types/kinds are preserved unsupported, not applied.
- Exact semantic replay ignores object-key/base ordering. A reused operation ID with different content blocks all variants and their descendants. Missing dependencies are pending; invalid field/entity/stream references, cycles and competing create identities block affected operations. Projections are recomputed so late discovery cannot leave an arrival-order winner.
- Equal concurrent field values retain all causal head IDs without a conflict warning. The visible winner among distinct concurrent values uses the parsed HLC tuple, with ordinal operation ID as a defensive final tie-break for identical clock tuples. Clock generation and stream-sequence allocation are implemented in the pure authoring core, separately from production persistence.
- Commands set explicit values (`status: "done"`), never toggles or "next status", so replay is safe.
- A deadline is one field whose value is the whole deadline object, so its date, time and timezone never mix across devices.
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

Limit: a device whose clock runs far ahead wins concurrent edits until others catch up. This is why the losing value is always kept and shown (§4) rather than discarded.

## 4. Structured fields and conflicts

Each structured field is a **multi-value register**. Each field keeps a small set of *versions*: `{opId, clock, value, bases}`.

- `bases` lists the versions of that field the device had when the user made the edit. Normally that is the single current version; after a conflict it is every competing version.
- The field's **heads** are the versions that no other known version lists as a base.
- **One head:** no conflict; it is the value.
- **Several heads:** concurrent edits. The head with the largest `clock` is shown and used everywhere (the calendar uses the winning deadline). The others are retained alternatives, and the record shows the small warning.
- Editing a field from a view that knows of its conflict resolves that conflict: the new value's `bases` include all heads known to that view when the edit is made. The new value supersedes them, the field is no longer conflicted and the old values need not remain active alternatives. Keeping the winner or restoring an alternative also writes a fresh value based on those heads. Editing a different field does not resolve this field's conflict.
- Resolution covers the versions known to the edited view, not an unseen concurrent edit. A later-arriving independent value can introduce another conflict. A later background update must not retrospectively change the edit's acknowledged bases.
- Heads depend only on the set of versions received, not on arrival order, so all devices converge. A version whose base has not arrived yet is still handled: when the base arrives, it simply stops being a head.
- Different fields have separate registers, so edits to different fields never conflict.
- Merge uses shared record identities and causal history, like a three-way merge: an unchanged side accepts the other side's later change, independent field changes combine, and competing changes to the same field retain the conflict behaviour above. “Later” means causally later, not merely a larger wall-clock timestamp. Matching concurrent values do not need a warning. Separately created records without shared identity/history remain distinct; labels alone do not establish a common ancestor. Suggested handbook/module matches still require confirmation.

Pruning: versions that are neither heads nor recent can be removed locally after the retention period (§11), only after shuffled/late-operation replay and stale-device recovery prove it safe. Until then keep the history; an unvalidated pruning rule must not lose causal information.

**No shared list fields.** Whole-list last-write-wins would lose additions from one device, so membership is owned by the child record.
- Each slot has a required `timetableId`; a timetable does not list its slots.
- Any future ordered list uses a sortable position field per item.

## 5. Deletion and edit-versus-delete

- `delete` and `restore` are lifecycle operations. Each `patch` lists in `lifecycleBase` the lifecycle operations it had seen (normally the `create`).
- A record is deleted while its latest lifecycle head is a `delete`. Deletion wins regardless of clocks; this is the "deleted stays deleted" rule and is not last-write-wins.
- A `patch` that did not see a `delete` (the delete is missing from its `lifecycleBase`) is a **concurrent edit to a deleted record**. The normal record stays deleted. The edit is applied to a recovery copy, and a warning offers restore.
- `restore` is deliberate and lists the `delete` it undoes as its base. The restored record keeps the concurrent edits.
- Deleted records stay as tombstones (ID, type and last field values) so late edits can be recognised. They are not removed before the retention and rebootstrap rules exist (§11).
- Choosing merge does not restore an explicitly deleted record. A deletion after an unchanged common base is accepted without a conflict; a concurrent local edit leaves the record deleted and preserves the edit recoverably. Restoration remains a deliberate action. Mere absence without deletion history is not a deletion.

## 6. Note bodies (Yjs)

- Each note document has its own Yjs document, so a note's merge history does not grow with other notes.
- Every local Yjs update is saved in SQLite in the same transaction as a `noteUpdate` operation that carries the update bytes (base64) and the document ID. Updates are applied in any order and any number of times; Yjs merges them.
- Large updates (for example pasting a long text) are split, or published as their own file referenced from the batch, so batches stay bounded.
- **Note history:** keep Yjs garbage collection on (smaller documents) and save explicit **revisions**: the full encoded state before a source-mode switch, before a restore and at most once an hour while a note is edited. The alternative, keeping all Yjs history (garbage collection off), allows any-point history but grows without limit.
- Locally, a background step replaces many stored updates for a document with one merged state. This is safe because merged and unmerged updates produce the same document.

## 7. Replacement and generations

Draft; it needs validation before implementation.

- "Replace cloud with local" publishes the local data as a new generation and records the generation in a small dataset descriptor file.
- A full-dataset replacement is confirmed against a specific cloud base. If another replacement has changed that base before this replacement commits, the attempted replacement stops and reopens the same merge/keep-cloud/keep-local dialogue against the latest cloud data. Preserve local work; require a fresh preview and confirmation rather than silently overwriting the competing replacement. The protocol must make the base check and commit safe against races; a read immediately before an unconditional write is not sufficient proof.
- A device that finds a newer generation stops publishing its old-generation operations, preserves its local data/pending work and fetches the replacement for review. It shows the same local-versus-cloud dialogue as first connection: merge and sync, keep cloud (replace local), or keep local (replace cloud), with the same preview and recovery safeguards. Cancel keeps the local data and leaves old-generation publication paused. There is no automatic replacement or replay.
- An explicitly selected merge must translate accepted local changes into valid current-generation operations; it must not replay the old outbox unchanged. Keeping local is a new deliberate cloud replacement. The identity mapping, deleted-record handling and generation transition still need protocol validation.
- "Replace local with cloud" keeps the previous local data as a recovery package before switching.
- Account switching preserves each account's local workspace and pending work separately. Work belonging to account A is never published to account B.

### Disconnecting a device (sign-out)

- Sign-out disconnects this device from Drive; it does not hide or delete its workspace. Attempt a final two-way sync: publish pending local edits and download/durably apply the latest structured data and note content, preserving local edits/conflicts, then disconnect. The user continues reading and editing the retained workspace locally without Google. Report the confirmed sync boundary truthfully; other devices may continue editing after it.
- File binaries may optionally be downloaded before disconnecting. Clearly distinguish files available locally from remote-only references; disconnecting must not claim undownloaded bytes are available offline.
- Preserve shared IDs/history so reconnecting to the same account can merge local-only changes. Retain account provenance so disconnecting cannot cause account A's records or pending work to upload automatically to B.
- If the final sync fails or the device is offline, explain that cached data may be outdated and some local edits may not have uploaded. Offer retry, cancel or an explicit disconnect using cached data. The cached-data choice preserves all local work and unconfirmed pending edits for future reconnection; it must not mark them published or report that latest-data download succeeded. Account isolation still applies.

## 8. Local tables (SQLite)

| Table | Contents | Written in the same transaction as |
|---|---|---|
| Record tables (`tasks`, …) | Current values for screens to read | The operation that changed them |
| `operations` | Every known operation, local and remote, keyed by `opId` | — (insert ignored if already present) |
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
| Both change the same deadline | Two heads: larger clock shown, other kept, warning |
| Three devices from different bases | Heads computed from the set of versions, independent of order |
| Note edited offline on two devices | Yjs updates merged; revisions for recovery |
| Delete versus edit | Lifecycle base check and recovery copy |
| Retried upload | `opId` idempotency |
| Crash before upload | Operation and outbox row saved with the edit |
| Crash during remote apply | Page and cursor in one transaction |
| Two tabs on one device | `seq` and clock allocated inside the write transaction |
| Clocks days apart | Deterministic order; loser kept and shown |
| Old device after format upgrade | Unknown versions stored, not applied |

## 11. Retention
The provisional recovery period is **30 days**, subject to review, for deleted-item recovery, alternatives, replacement/merge recovery copies and note revisions. The expiry starting point, treatment of newly discovered old changes, storage limits and low-space behaviour still need definition before cleanup. Resolving a known conflict removes its old values from active alternatives (§4).

User-visible recovery expiry does not by itself make sync history safe to delete. Keep the causal/deletion metadata required to prevent a stale device reviving superseded or deleted content. Validate checkpoint/rebootstrap and pruning safety before implementing cleanup; keep all history during protocol validation. The 30-day period does not authorize unsafe tombstone removal.

## 12. Open decisions and validation gaps

Product-level guarantees in ADL-009 still apply. Selected behaviour is stated in §§2, 4 and 7. Recommendations below remain proposals. Start with a task-only model; the model must not silently settle open questions.

### First-stage simulation status

The task-only create/patch simulation is implemented and tested; no further product decisions block this stage. Conflict resolution, merge/deletion behaviour, replacement/reconfirmation, account isolation and disconnect outcomes are selected. The protocol details below still need explicit specification and executable validation; this readiness statement is not evidence that the protocol works.

Keep the first model independent of SQLite, Google credentials, UI and cleanup. Android storage checks remain required before persistence integration changes, but do not block this pure model. Carry deferred choices as explicit boundaries rather than silently selecting them.

### User decisions that can remain open during the task simulation

- The supported backward-compatibility range and upgrade policy. Compatibility is required; exact version conversions and handling of future formats must be specified before release. Preserving unknown payloads remains required; pausing publication is an unselected option.
- The provisional 30-day recovery policy's expiry starting points, safe history pruning, storage limits and low-space behaviour. Keep everything during validation; agree details before cleanup or claiming bounded storage.
- Production Google credential persistence/renewal and the permitted hosting/server boundary. The retained token spike is not a selected production sign-in solution.
- Markdown-source merge behaviour and note-history recovery presentation. Tiptap/Yjs and explicit revision triggers are selected; the source-mode merge candidate in ADL-010 is not.
- The recovery/export package format, attachment-byte coverage, disconnect file-download choices and destructive clearing controls. A structured-record snapshot alone is not a complete recoverable workspace.

Merge follows shared identity/history and preserves explicit deletions (§§4–5). Exact identity mapping after replacement and confirmed matching of separately created handbook/module records still need specification and tests. Markdown-source merge review is deferred until editor integration.

### Protocol details to specify and test

These require engineering work; user approval of a desired outcome does not prove an algorithm safe.

1. **Envelopes and validation:** define JSON Schemas for each operation kind, lifecycle bases, reset descriptors, batches, checkpoints and recovery manifests. Specify valid field paths/types, payload bounds, missing dependencies, duplicate IDs with different contents, malformed causal graphs and quarantine. Never silently ignore conflicting bytes solely because an `opId` already exists.
2. **Metadata authoring and restart validation:** sequence/HLC scope and restart rules are selected in §3. Validate allocation, receive eligibility, rollback, far-future values, ties, overflow, retries, stream isolation and recovery using a serialized durable simulation. Actual SQLite transactions, multi-tab locking and account/replacement integration remain separate validation gaps.
3. **Field causality:** prove head computation for missing/transitive bases and late ancestors. Test edits from a known conflicted view superseding its known heads, stale/unknown alternatives arriving around submission, explicit keep/restore actions and equal-value concurrent edits. Separate removal of resolved alternatives from the causal metadata needed to prevent replay from reviving them.
4. **Lifecycle causality:** define the lifecycle graph and head-selection rule. “Latest lifecycle head” is ambiguous when heads are concurrent. Missing a delete from a patch's direct bases does not by itself distinguish a pre-delete edit from a concurrent one or an edit causally after a restore. Define recovery derivation for every arrival order; test concurrent deletes, restore versus an unseen delete, duplicate restores and late patches without accidental resurrection.
5. **Replacement publication:** define an unambiguous replacement identity, parent/base, required snapshot/content coverage and the point at which a replacement is committed. Cover two replacers, interrupted staging, an offline publisher racing replacement and a crash during local switch. Prove that only a replacement based on the still-current cloud base can commit; another contender must stop and reopen the latest merge dialogue. A descriptor must not activate an incomplete dataset. Safety must hold even before a stale device discovers the replacement.
6. **Bootstrap/discovery:** define how a fresh client combines listings, checkpoints and a change cursor without missing a concurrent upload; how expired cursors rebootstrap; and how paginated changes handle missing, updated or deleted batch files. Distinguish received, validated, durably applied and confirmed-published work.
7. **Durability and compaction:** commit local sequence/clock, operation, materialized record and outbox together; commit remote durable progress consistently. Preserve unpublished note updates when merging local Yjs storage. Prove checkpoint coverage and stale-device handling before deleting history; define a safe stop/retry path for low storage.
8. **Cross-record invariants:** specify how field merges interact with unique ownership, folder cycles and temporarily missing references. Per-field convergence alone does not guarantee a valid domain graph; never repair conflicts by silently deleting records or clearing IDs.

### Next validation slices

The first-stage core covers task create/patch decoding, causal field heads, known-conflict edits, equal-value heads, replay/collision handling, missing/invalid dependencies and three-replica delivery schedules. It is not connected to SQLite, Drive or UI.

Metadata authoring/restart now has a pure implementation and bounded serialized-store tests, including 24 recipient delivery orders and seeds 1–20 with 30 edits each. Atomic image replacement and serialized writers remain assumptions, not platform acceptance. Continue with deletion/restoration, replacement/reconnection, then publication/discovery/account/disconnect simulation in independently reviewable increments. Define each stage's contracts before implementing it. The simulated replacement commit mechanism must be identified as an assumption and validated against real transport capabilities before integration. Integrate with transactional SQLite only once the model's applicable invariants pass, then validate the protocol through Drive. Note-body/attachment acceptance and safe pruning remain separate; passing field/metadata tests does not complete M04.
