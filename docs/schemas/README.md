# Storage schemas

Initial v1 JSON record contracts using [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12/schema). Each schema includes an example.

| Schema | Purpose |
|---|---|
| [AppData](app-data.schema.json) | Complete collection across all handbooks; its `id` is the children's `appDataId`. |
| [Handbook](handbook.schema.json) | Academic context, institution and dates for the [Handbook's academic period](../PRODUCT.md#academic-structure). |
| [Module](module.schema.json) | One course enrolment within a handbook. |
| [Timetable](timetable.schema.json) | A handbook's timetable; slots reference it through timetableId. |
| [Slot](slot.schema.json) | Recurring class pattern: module, day, time, venue and weeks. |
| [ParsingDraft](parsing-draft.schema.json) | Modules and classes read from a timetable image, awaiting review; not a record. |
| [Task](task.schema.json) | Completable work with an optional module and deadline. |
| [Event](event.schema.json) | Something to attend, with an optional module and its dates. |
| [Deadline](deadline.schema.json) | An instant with its original timezone and entered date/time; embedded in a task as its deadline and in a timed event as its start and end. |
| [Folder](folder.schema.json) | A named folder of notes, files and other folders in one module, or in General. |
| [Note](note.schema.json) | A note's title, module and folder; its text is stored separately under its ID. |
| [Attachment](attachment.schema.json) | A logical uploaded file, its filename and the module and folder it belongs to. |
| [ContentLink](content-link.schema.json) | A connection from a task, event or note to a file, or between other records, that copies and owns nothing. |
| [Annotation](annotation.schema.json) | One mark on a page of a PDF: marked text, a drawing, a shape, a comment, a text box or a picture. |
| [Common](common.schema.json) | Reusable definitions for IDs, dates, times and timezones. |
| [Sync contracts](sync-contracts.md) | How synced data is identified, stored and sent. |
| [Record snapshot](record-snapshot.schema.json) | Version 1 file format for one record of any synced kind uploaded to Drive. |
| [Note version file](note-version-file.schema.json) | Version 1 file format for one full copy of a note's text uploaded to Drive. |
| [Drive record transport](drive-transport.md) | How the Drive sync uploads, finds and applies record files, note text and file contents. |
| [Conflict and recovery contracts](../CONFLICT.md) | What happens on conflicts, deletion, restore, the bin and account changes. |

Each JSON file retains its validation keywords and examples. The app enforces these contracts with Valibot schemas in `src` ([ADL-012](../ADL.md#adl-012)); a contract change updates both. The [diagrams](../diagrams/README.md) show the relationships.

Synced tasks and events are stored as Automerge documents holding their fields plus the `trashed` flag described in [CONFLICT.md](../CONFLICT.md#4-task-lifecycle-protocol).

## Data model rules

### Representation

- AppData has `schemaVersion: 1` and an `id`. Every child record carries `appDataId`, which refers to the enclosing AppData: the complete local/account dataset across all handbooks, not a handbook or Google account ID.
- Optional values are explicit `null`, and empty lists are `[]`. `description` on tasks and events may also be absent, which means the same as `null`. Every AppData collection is required.
- AppData holds flat typed collections. Module tasks and general-inbox tasks share `tasks`, and module events and General events share `events`; folders, notes, files and PDF annotations do the same. Relationships use IDs, never nested duplicates, and resolved query results are not stored.
- AppData is a collection model. It is not a load/upload unit, not a Drive file layout, not a database index plan and not a complete backup. It excludes separately stored note bodies and file bytes, as well as sync and recovery history.
- Schemas reject unknown properties and unknown versions. Keep unsupported incoming payloads separately and ask for a compatible app version; never strip fields and overwrite newer data.
- Schema validation does not fill defaults, check references or persist anything. Those checks belong at explicit domain/storage boundaries.
- The `modulo.example` `$id` values are identifiers, not download endpoints.

### Cross-record rules

- Every child record has `appDataId === AppData.id`. Reject duplicate record IDs, even on non-identical objects. IDs are opaque, generated offline and globally unique; module codes and names are editable labels.
- Each module belongs to one handbook through `handbookId`. A module has a code, a name or both; at least one is required, and the label shown is the code when there is one. What handbooks and modules mean to the user is in [PRODUCT.md](../PRODUCT.md#academic-structure).
- Handbook `educationLevel` is `secondary`, `jc`, `polytechnic` or `university`; `studyYear` is the year of study or school level as a number (Year 2, Secondary 2, JC 1); `academicPeriod` names the semester or trimester and is `null` for school Handbooks, which cover the whole year. `institution` is the university's ID (`nus`, `ntu`, `smu`, `sutd`, `sit` or `suss`) or the polytechnic's ID (`sp`, `np`, `tp`, `nyp` or `rp`), and `null` for Others and for school Handbooks. `programmeOrLevel` is free text for a programme and stays `null` until it is collected.
- Handbook `startDate` and `endDate` describe its full academic period. `teachingPeriod` runs from Week 1 through the last day of finals and lies inside the Handbook period; it is the timetable's active range ([PRODUCT.md](../PRODUCT.md#timetable)). `specialWeeks` lists the breaks inside the teaching period (`recess`, `reading`, `finals`, `march-holidays`, `june-holidays`, `september-holidays`), each kind at most once, in date order and not overlapping each other; they may overlap teaching weeks. A Handbook with no teaching period has no special weeks. Each value is written whole, so a merge never combines parts of two versions.
- Each handbook has one timetable. Each slot names its timetable through `timetableId`, and its module belongs to that timetable's handbook. The timetable stores no slot list, so slots added on different devices never overwrite each other.
- `moduleId: null` on a task or event means intentionally unassigned (General). A non-null ID that is temporarily unresolved during partial sync is a different state and must not be cleared.
- Folders, notes and attachments name their module directly, and `moduleId: null` means General, which is outside handbook filtering. The app shows each module's notes and files as its notebook; there is no notebook record. `parentFolderId: null` or `folderId: null` means the module's top level.
- A folder's module never changes. An item whose folder is missing, or belongs to another module, counts as being at its module's top level. Refuse a move that would put a folder inside itself; when two devices' moves make a loop, the folder in it with the lowest ID counts as being at the top level, and nothing is rewritten.
- A note's text is one Yjs document stored under the note's ID. A note's title may be empty.
- An attachment holds its file's type, size, SHA-256 and content reference. They never change, because a file's contents never change; only its name, module and folder do. `embedded` is true for an image pasted into a note or placed on a PDF, never changes, and keeps the file out of file lists. The contents may still be waiting to upload. The SHA-256 is computed from the bytes when a file is added, and the stored byte size is checked before contents are opened.
- An annotation names its PDF through `attachmentId`, which never changes, and neither do its page, kind, author, creation time or drawn strokes. Its ID is its name in the PDF library and in an exported PDF. Each stroke of a drawing is an annotation of its own there, named by the record's ID, a slash and the stroke's number from 0.
- An annotation's `geometry` depends on its kind and is one value, written whole. A drawing has none. Strokes made close together share one record, which keeps the number of synced files down, and `strokeEdits` lists the ones that were moved, restyled or erased since, so the drawn strokes are stored once. A drawing whose every stroke is erased is deleted instead. The note on a mark is its `text`, and each stroke's is in `strokeNotes`. Positions are rounded to 0.01 points when written.
- A picture on a PDF is an annotation whose `imageId` names the attachment holding its image, which never changes. The two are saved together. The image stays in its PDF's module and folder, is kept available offline with it, and isn't deleted with the picture, so the picture can be restored. PDFs hold only PNG and JPEG, so an image in another format is converted before it is saved. In an editable copy of the PDF a picture is a stamp named `ModduePicture`, by which it is known when the copy is added to Moddue; its image is then read back, a JPEG as the same file and anything else as a PNG with the same pixels. A picture's `color` isn't used and is `#000000`.
- An annotation whose PDF hasn't arrived is kept and shows once it does. Copying a PDF copies its live annotations as new records, and its pictures' images as new attachments.
- Content links connect modules, tasks, notes and attachments through typed `{ type, id }` references. Their endpoints must exist (or stay visibly unresolved during partial sync). Reject self-links and duplicate directed pairs. Links confer no ownership and no cascading deletion.
- A file placed in a note's text is linked by the text itself: a `file` node with the attachment's `id` and the `name` it had when added. No content link is written for it, so readers of a file's links combine both, counting a note once.

### Tasks and deadlines

- Task status is `pending`, `ongoing` or `done`. Turning the Ongoing setting off never rewrites stored values.
- The task type is stored in `Task.category` as one of `assignment`, `quiz`, `exam`, `tutorial`, `homework` or `admin`. The list can grow, and a saved value outside it stays valid.
- A deadline is one atomic value. An omitted input time resolves to `23:59` before storage, and stored times have minute precision. The deadline stores the originating IANA timezone, the entered local date/time and the UTC instant, which must agree. Resolve ambiguous or nonexistent local times explicitly. Changing the viewer's timezone never edits a stored deadline.
- `Task.start` is optional and holds an exam's start in the deadline format; the deadline is then the exam's end. The form keeps the start earlier than the end, and a task without a start is a plain deadline.

### Events

- `Event.when` is one atomic value, written whole. A full-day event stores its first and last date, both included, with no timezone, so it stays on the same dates everywhere. A timed event stores its start and end in the deadline format, with the end after the start; it is over at its end.
- An event ending at midnight stores `00:00` on the next date.
- Event status is worked out from `when` and the current time and is never stored.

### Timetable

- Slots store local times for any of the seven weekdays. There are no weekday, time-of-day or institution-specific restrictions.
- A class that crosses midnight is stored as two slots: one ending at `24:00` on its start day, and one starting at 00:00 on the next day. `24:00` is allowed only as a slot's end time. After a Sunday class the second slot's weeks are one week later: odd becomes even and the reverse, and selected weeks each move up one, dropping any past the last teaching week.
- Week patterns are all, odd, even or an explicit list of positive teaching-week numbers. `weekPattern: null` (unknown, for example an imported class that runs on date ranges) runs in every teaching week, like all. Validate week numbers against the academic calendar.
- Missing source details (venue, class type, group) stay `null`; never fabricate them.
- A parsing draft holds the Module and Slot fields an image can show, in the same formats, with each module's classes inside it because the draft has no IDs. A class crossing midnight is already split in two. Accepting a draft adds the IDs, Handbook, timetable and timezone, and matches its modules to existing ones. Until then it is not a record and is never synced.
- Validate real dates, timezones and ordered ranges.

### Content references

- `contentRef` on attachments identifies separately stored content. It is never inline base64, a device path or a provider-specific ID. Local and remote location mappings are separate infrastructure data.
- Automerge record documents (tasks, events, Handbooks, modules, timetables, slots, folders, notes, attachments, links and annotations) use their record schema plus the `trashed` flag; they are separate from JSON exports. Generation changes, backup packages, academic-calendar data and device caches each need a versioned contract before they are built. Sync details are in the [sync contracts](sync-contracts.md).
- An export/restore package needs referenced content and its own versioned manifest in addition to AppData.

### Queries

Shared queries assemble ID-linked records for screens, for example a task with its resolved module. Query results are never stored or synced. The selected handbook is a device preference.
