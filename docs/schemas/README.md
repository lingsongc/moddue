# Storage schemas

Initial v1 JSON record contracts using [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12/schema). Each schema includes an example.

| Schema | Purpose |
|---|---|
| [AppData](app-data.schema.json) | Complete collection across all handbooks; its `id` is the children's `appDataId`. |
| [Handbook](handbook.schema.json) | One semester's academic context, institution and dates. |
| [Module](module.schema.json) | One course enrolment within a handbook. |
| [Timetable](timetable.schema.json) | A handbook's timetable; slots reference it through timetableId. |
| [Slot](slot.schema.json) | Recurring class pattern: module, day, time, venue and weeks. |
| [Task](task.schema.json) | Completable work with an optional module and deadline. |
| [Deadline](deadline.schema.json) | Due instant with its original timezone and entered date/time; embedded in a task. |
| [Notebook](notebook.schema.json) | A module's note collection, or the general notebook. |
| [NoteFolder](note-folder.schema.json) | A named folder within a notebook, optionally nested. |
| [Note](note.schema.json) | Authored-note metadata: title, notebook, folder and document reference. |
| [NoteDocument](note-document.schema.json) | Reference to separately stored, mergeable note content. |
| [Attachment](attachment.schema.json) | A logical uploaded file and its filename. |
| [AttachmentVersion](attachment-version.schema.json) | One immutable file version, including content reference, hash and size. |
| [ContentLink](content-link.schema.json) | An additional connection between modules, tasks, notes or attachments. |
| [Common](common.schema.json) | Reusable definitions for IDs, dates, times and timezones. |
| [Sync contracts](sync-contracts.md) | Selected Automerge/SQLite/Drive boundaries, native history, persistence and transport validation. |
| [Task snapshot](task-snapshot.schema.json) | Immutable v1 Drive envelope around a complete native task snapshot; cross-checks and harness caps are in the transport contract. |
| [Manual Drive task transport](drive-task-transport.md) | Scoped publication, durable inbox/discovery, session fences and controlled harness. |
| [Conflict and recovery contracts](../CONFLICT.md) | Authoritative merge, conflict, deletion/restoration, warning, retention and reconciliation rules; task lifecycle protocol. |

Cross-record invariants and storage rules are in [ADL-014](../ADL.md#adl-014). Register schemas locally by `$id`; the identifiers are not download endpoints. Enable date/date-time format checking in the validator. Each JSON file retains its validation keywords and examples.

Native task history uses Automerge binary documents with the application fields and lifecycle property defined in [CONFLICT.md](../CONFLICT.md#4-task-lifecycle-protocol). No custom JSON task-operation format is used.
