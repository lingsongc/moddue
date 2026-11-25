# Sync contracts

Status: **agreed direction, 22 November 2026.** The user accepted the recommendation for all five decisions in §11. This sets the M03 contracts that M04 needs: operations, edit order, conflicts, deletion, note-body updates and local tables. Nothing here is implemented, and §7 (generations) and §9 (Drive publication) still need validation in the Drive spike and M04. JSON Schema files for operations follow before implementation. It builds on `docs/plan/plan.md` §8 (selected direction B: immutable change batches plus checkpoints) and the record schemas in this folder.

## 1. Identities

| Identity | Meaning | Rules |
|---|---|---|
| `appDataId` | One dataset (all of a user's records) | Already in every record. One active cloud dataset per Google account. |
| `generation` | Integer bumped when a dataset is replaced (replace cloud with local, or a validated rebootstrap) | Operations from an older generation are never applied to a newer one (§7). |
| `deviceId` | Random UUID created on first launch of an installation | Generated/stored on the installation and carried in its operations; never reused after app data is cleared or the app is reinstalled. |
| `opId` | UUID of one operation | Global idempotency key: applying the same `opId` twice changes nothing. |
| `seq` | Per-device counter, allocated inside the local write transaction | Gap-free and increasing per `deviceId`, so a peer can tell whether it is missing a device's operations. |
| Google account | The account's stable subject ID (`sub`) | Kept outside records. Credentials, outbox and cursors are stored per account so accounts never mix. |

## 2. Operations

Every local change is one immutable operation, saved in the same SQLite transaction as the record change it describes.

```json
{
  "schemaVersion": 1,
  "opId": "0b7f…",
  "appDataId": "4c1e…",
  "generation": 1,
  "deviceId": "9a2d…",
  "seq": 418,
  "clock": "2026-11-22T09:15:03.120Z/0003/9a2d…",
  "editedAt": "2026-11-22T09:15:03.120Z",
  "entityType": "task",
  "entityId": "7d31…",
  "kind": "patch",
  "lifecycleBase": ["c0de…"],
  "fields": {
    "completed": { "value": true, "bases": ["5e11…"] }
  }
}
```

- `kind` is one of: `create` (all initial fields), `patch` (changed fields only), `delete`, `restore`, `noteUpdate` (§6).
- Commands set explicit values (`completed: true`), never toggles, so replay is safe.
- A deadline is one field whose value is the whole deadline object, so its date, time and timezone never mix across devices.
- `editedAt` is the device's wall time at the edit, used for display ("edited on phone, 9:15"). It is never changed by upload or reconnect time.
- Unknown `schemaVersion` values or entity types are stored untouched and not applied; the app asks for an update instead of overwriting them.

## 3. Edit order: hybrid logical clock

`clock` is a hybrid logical clock (HLC): wall-clock milliseconds, a counter and the device ID. Each device keeps its last clock. On every local edit it takes the larger of its wall time and its last clock, increasing the counter if needed. On receiving operations it advances its last clock past the largest received value.

Result: an edit made after a device has seen another edit always has a larger clock, even if this device's wall time is behind. For truly concurrent edits the clock roughly follows wall time, and the device ID breaks exact ties. Ordering is total and identical on every device.

Limit: a device whose clock runs far ahead wins concurrent edits until others catch up. This is why the losing value is always kept and shown (§4) rather than discarded.

## 4. Structured fields and conflicts

**Decision 1 (agreed): model each structured field as a multi-value register.** Each field keeps a small set of *versions*: `{opId, clock, value, bases}`.

- `bases` lists the versions of that field the device had when the user made the edit. Normally that is the single current version; after a conflict it is every competing version.
- The field's **heads** are the versions that no other known version lists as a base.
- **One head:** no conflict; it is the value.
- **Several heads:** concurrent edits. The head with the largest `clock` is shown and used everywhere (the calendar uses the winning deadline). The others are retained alternatives, and the record shows the small warning.
- Resolving is an ordinary edit whose `bases` are all heads, whether the user keeps the winner or restores an alternative. Every device then sees one head, so the conflict is resolved everywhere and does not come back.
- Heads depend only on the set of versions received, not on arrival order, so all devices converge. A version whose base has not arrived yet is still handled: when the base arrives, it simply stops being a head.
- Different fields have separate registers, so edits to different fields never conflict.

Pruning: versions that are neither heads nor recent can be removed locally after the retention period (Decision 5), only after shuffled/late-operation replay and stale-device recovery prove it safe. Until then keep the history; an unvalidated pruning rule must not lose causal information.

**Decision 2 (agreed): replace list-valued fields that several devices edit.** Whole-list last-write-wins would lose additions from one device.
- `Timetable.slotIds` is removed; each slot has a required `timetableId` (applied to `timetable.schema.json`, `slot.schema.json`, the AppData example and the academic diagram on 22 November 2026).
- Any future ordered list uses a sortable position field per item.

## 5. Deletion and edit-versus-delete

- `delete` and `restore` are lifecycle operations. Each `patch` lists in `lifecycleBase` the lifecycle operations it had seen (normally the `create`).
- A record is deleted while its latest lifecycle head is a `delete`. Deletion wins regardless of clocks; this is the agreed "deleted stays deleted" rule and is not last-write-wins.
- A `patch` that did not see a `delete` (the delete is missing from its `lifecycleBase`) is a **concurrent edit to a deleted record**. The normal record stays deleted. The edit is applied to a recovery copy, and a warning offers restore.
- `restore` is deliberate and lists the `delete` it undoes as its base. The restored record keeps the concurrent edits.
- Deleted records stay as tombstones (ID, type and last field values) so late edits can be recognised. They are not removed before the retention and rebootstrap rules exist (`docs/plan/plan.md` §8.5).

## 6. Note bodies (Yjs)

- Each note document has its own Yjs document, so a note's merge history does not grow with other notes.
- Every local Yjs update is saved in SQLite in the same transaction as a `noteUpdate` operation that carries the update bytes (base64) and the document ID. Updates are applied in any order and any number of times; Yjs merges them.
- Large updates (for example pasting a long text) are split, or published as their own file referenced from the batch, so batches stay bounded.
- **Decision 3 (agreed): note history.** Keep Yjs garbage collection on (smaller documents) and save explicit **revisions**: the full encoded state before a source-mode switch, before a restore and at most once an hour while a note is edited. The alternative, keeping all Yjs history (garbage collection off), allows any-point history but grows without limit.
- Locally, a background step replaces many stored updates for a document with one merged state. This is safe because merged and unmerged updates produce the same document.

## 7. Replacement and generations

Draft only; it needs validation before implementation (`AGENTS.md`).

- "Replace cloud with local" publishes the local data as a new generation and records the generation in a small dataset descriptor file.
- A device that finds a newer generation stops publishing. It keeps its pending operations as a recovery package, downloads the new generation and warns. Its old pending work can be reviewed but is never applied automatically, so an old device cannot undo a replacement.
- "Replace local with cloud" keeps the previous local data as a recovery package before switching.

## 8. Local tables (SQLite)

| Table | Contents | Written in the same transaction as |
|---|---|---|
| Record tables (`tasks`, …) | Current values for screens to read | The operation that changed them |
| `operations` | Every known operation, local and remote, keyed by `opId` | — (insert ignored if already present) |
| `field_versions` | Register versions per entity/field (§4) | Its operation |
| `outbox` | Local operations not yet confirmed published | The local edit |
| `note_updates` / `note_revisions` | Yjs updates and saved revisions | The `noteUpdate` operation / revision request |
| `sync_state` | Per account: Drive change cursor, last clock, device sequence | The remote page whose operations it covers |

Applying a remote page inserts its operations, updates records and registers, and then advances the cursor, all in one transaction. A crash part-way replays the page safely, and the cursor never skips unapplied data.

## 9. Drive publication (outline)

- Location: the hidden app-data folder (`drive.appdata` scope).
- A batch file holds a bounded list of one device's operations in `seq` order, with a durable `batchId`. File names are descriptive only; queries use `appProperties` (`appDataId`, `generation`, `deviceId`).
- Discovery uses the Drive Changes API on the app-data space with a persisted page token. A retried upload that creates a duplicate file is harmless because operations are deduplicated by `opId`.
- Checkpoints (merged state for faster first sync) are caches; devices rebuild from operations if a checkpoint is missing or doubtful.
- **Decision 4 (agreed):** one operation stream for records and note updates, plus per-note snapshots, rather than separate files per note. Measure first-sync time on a new device in M04, and move note updates into per-note files if it is too slow; the operation format stays the same either way.

The exact Drive calls are proven in the sign-in and Drive spike before M04 depends on them.

## 10. How the acceptance cases map

| `docs/plan/plan.md` §8.6 case | Covered by |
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

## 11. Decisions (agreed 22 November 2026)

1. Multi-value registers with heads for structured fields (§4).
2. `Slot.timetableId` replaces `Timetable.slotIds` (§4). Schemas updated.
3. Note history through explicit revisions with Yjs garbage collection on, rather than full Yjs history (§6).
4. One operation stream for records and note updates, with per-note snapshots; measure in M04 (§9).
5. Retention: keep all alternatives, tombstones, recovery copies and revisions during M04 testing, and choose periods before any cleanup is built. Starting proposal to confirm then, not yet agreed: 30 days for recovery copies and alternatives, 90 days for note revisions, tombstones until every known device has caught up.
