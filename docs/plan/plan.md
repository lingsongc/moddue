# Moddue — Product and Architecture Plan

Updated: 25 November 2026 (Asia/Singapore).

Tracked product plan. This plan records decisions and proposals; it does not authorise implementing the whole application. Read `AGENTS.md` for workflow, `docs/plan/requirements.md` for acceptance and `docs/plan/timeline.md` for milestone order.

## Current state

- The application is a title-and-Save form with validation, saved-count feedback and atomic task/pending-operation writes in the isolated `moddue-sqlite-prototype` database. No task list, product navigation, Drive sync, parsing service or browser offline app shell exists.
- Shared React Aria components remain; their review previews and draft were removed. The user accepted the component batch. Wider screen layouts and native/accessibility acceptance remain open.
- Capacitor 8.6.2 wraps bundled Vite assets for Android. Shared SQL/repositories/migrations use `@sqlite.org/sqlite-wasm` 3.54.1-build1 in a worker/OPFS on web and `@capacitor-community/sqlite` 8.1.1 on Android. The earlier storage prototype/importer is removed. Migration 2 drops its unused marker table without rewriting migration 1.
- Tiptap 3, `@tiptap/markdown` and Yjs were selected after the 22 November spike. The spike was deleted; editor packages are not installed in the app. Source-mode merging, persisted Yjs contracts and full Android input acceptance remain open.
- The sync contract direction was accepted on 22 November. Generation/reset safety and Drive publication/discovery still need proof. Slots reference `timetableId`; per-class dated cancellations/overrides were dropped. Academic-calendar breaks and single-day exceptions remain in scope.
- Evidence and limits: [SQLite](sqlite.md), [editor spike](editor-spike.md). Historical command results are not current test runs.

**Next increment:** the M03 browser/Android sign-in and Drive feasibility spike. Keep it isolated from product features and agree its dependency choice and checks before implementation. M03 remains in progress; M04 has not started.

## 1. Confirmed direction

Build a fresh student workspace with shared TypeScript/React feature and domain code for browser and Android APK. Thin platform adapters are allowed. Personal/friends use comes first, with future public expansion and no cross-user content sharing. No legacy-data importer is needed; future migrations for this application's own schemas are required.

Prioritise local-first saves, Drive sync/conflicts, timetable image parsing, modules, tasks, deadline calendar and authored notes, with necessary offline/files support. Support full local-only use without Google. Parsing may be online without Google sign-in, through a fresh protected Gemini service with practical limits and manual alternatives. Closed-app sync is not required.

Desktop must support comfortable writing and keyboard use; mobile prioritises checking classes/deadlines and quick capture. Use React Aria directly under Moddue components, CSS Modules/custom properties and the design rules in [DESIGN](../DESIGN.md). GPA, study sessions and internship tracking are lower priority. Recurrence/reminders follow core. Home customisation and syllabus delivery priority remain explicit open decisions.

## 2. Reference repository and lessons

The old [Modulo repository](https://github.com/yujiankoh/modulo/tree/0b4258d1d549087c48d02850823d7eec6d27f5bd) was statically reviewed at that commit. It is reference material, not this checkout or proof that its behaviour works here.

Retain the useful academic workflows: handbooks/modules, manual and reviewed image timetable entry, odd/even classes, deadlines, local editing and file context. Its separate web/Kotlin implementations and whole-state timestamp-based Drive reconciliation are not the new architecture. Uploaded PDF/image bytes already lived in separate files; an authored-note editor, robust multi-device merging, pinned offline file library and web offline shell were not established. Recurrence, home widgets, internship tracking and syllabus weights are new work rather than demonstrated carryovers.

## 3. Product boundaries

One personal cloud dataset per Google account; account isolation and recovery snapshots are internal boundaries, not selectable parallel workspaces. Preserve editing through connection failure, save locally first and distinguish local-save success from cloud/device sync state.

Core excludes cross-user sharing, legacy import, unrelated personal calendar events, built-in PDF annotation, advanced table formatting and per-class dated timetable overrides. Do not infer LMS/email ingestion, arbitrary widget resizing, full document editing or unlimited free parsing. Portable export/undo details remain proposals pending scope decisions.

## 4. Selected stack and remaining choices

| Area | Current choice | Remaining work |
|---|---|---|
| UI/build | TypeScript, React, Vite, React Aria, CSS Modules/custom properties | Product layouts, routing and wider accessibility acceptance |
| Android | Capacitor 8.6.2, bundled `dist/`, native project in `android/` | Native auth/files/input, physical-device and upgrade checks |
| Local structured storage | SQLite with shared repositories/transactions/migrations and selected web/native adapters | Production records, supported matrix, quota/lifecycle acceptance |
| Tests | Node built-in runner + tsx; app/tests covered by typecheck | Select rendering/browser automation only for concrete needs |
| Editor | Tiptap 3, Markdown extension, Yjs collaboration, KaTeX maths | Source-mode merge method, Yjs storage/transport, mobile composition and large notes |
| Sync | Immutable change batches/checkpoints; HLC and multi-value field registers | Operation schemas, convergence/reset simulations, real Drive spike |
| Online services | Google Drive; fresh protected Gemini integration | OAuth adapters, hosting, anonymous admission/rate limits |
| Attachments | Separate immutable binary versions; on-demand fetch and file/module pinning | Browser/native byte stores, size/cache limits and transfer recovery |
| Browser offline startup | Required for release; not implemented | App-shell cache/update strategy and hosting headers |

No hosted collaboration service, paid central database, ORM or second mutable global record graph is selected. iOS/Windows remain future compatibility considerations; Electron is a separate packaging decision. Library/hosting capabilities and costs need checking when actually adopted.

## 5. Navigation and connected workflows

Bottom navigation: **Home, Calendar, Add task, Notes, More apps**. Add task opens a dedicated capture page. More apps exposes every implemented internal feature; quick links use those same destinations. Timetable has a default Home widget and a full page through More apps.

Use module context to prefill related work and connect classes, tasks, notes and files. General capture must work without module setup. Home supports reorderable full widgets and quick links; its detailed editing/layout/sync policy remains open. Calendar contains deadlines, including administrative work; class sessions remain in Timetable. Desktop navigation adaptation and representative screen designs remain open.

## 6. Feature requirements

### 6.1 Semesters, modules and timetable

- Retain multiple semesters, academic year/term dates and teaching breaks.
- Give semesters, modules and individual class sessions stable IDs; use references rather than module-name matching.
- Use `Handbook` as the domain name for one semester. Represent the selected handbook as a preference, not by copying active/inactive records into different schema locations.
- Preserve manual timetable entry and reviewed image import, including merge versus replacement.
- Support odd/even patterns, explicit teaching-week selections and weekend sessions. Per-date class cancellations and overrides are out of scope (user decision, 25 November 2026).
- Keep timetable and home teaching-week calculations in one shared domain module.
- Clarify break handling instead of automatically inheriting the old rule where any overlap suppresses the entire week.
- Add a narrow academic-calendar provider boundary for obtaining breaks. Initial provider: official NUS calendar; broader module/catalogue/class-group imports are outside the initial integration. The [NUSMods API](https://api.nusmods.com/v2/) remains an investigated future option, not a core dependency.
- Use the [NUS Registrar academic calendars](https://www.nus.edu.sg/registrar/calendar) as the NUS break source. The reviewed page publishes calendar documents; no general machine-readable calendar API was established. Validate automated document retrieval/extraction; use a versioned curated dataset derived from the official document or reviewed import if reliable automatic extraction is unavailable. Retain source URL, academic year/term and last verification date. Offer manual correction. Do not describe PDF extraction as an official calendar API.
- Calendar identity must include institution, education level/programme where relevant, academic year and term/calendar variant. Future universities and other levels can supply their own providers and break dates without altering the core timetable/sync model; do not apply NUS rules globally.
- Distinguish recess/holiday breaks from reading/exam periods and single-day exceptions; import explicit classifications instead of treating every non-teaching label as an identical break. Preview the dates and their timetable effect. Breaks apply to every class; per-class date exceptions are out of scope (§6.1).
- Cache accepted break data for offline use. Source refreshes must not overwrite user corrections silently, and fetch failures must retain the last accepted data. This integration supplies calendar rules; it does not replace image-parsed or manually entered class sessions.

### 6.2 Tasks; recurring assignments after core

- Confirmed task presentation: a Kanban board with **Not started**, **In progress** and **Completed**. In progress is enabled by default and can be disabled for the whole board, leaving Not started and Completed. Show confirmation before automatically moving all existing In progress tasks to Not started; cancellation preserves tasks and the setting. Setting persistence/sync scope remains open.
- Clicking a task opens details with edit options. Provide sorting by deadline and by module; no manual ordering. Sort direction, ties and undated handling remain open. Mobile full-board layout uses tap-only status tabs. Card swipes change status: right advances one active status, left goes back one, skip disabled In progress and stop at ends. Fast swipes or sufficient travel commit immediately; short slow swipes snap back without a change. Specify thresholds, vertical-scroll/tap discrimination, single-action commitment and recovery feedback before implementation. Retain a non-gesture Move to action; home widget presentation remains open.
- Add task uses its own dedicated page. The large calendar day dialog shows date, previous/next-day controls, deadlines and Add task; task details replace its body with Back. Add task navigates to the dedicated page with the selected date prefilled. User is deciding between bottom drawer and large centred dialog on phone; neither presentation is approved yet.
- The initial task schema currently has only a `completed` boolean. Before implementing this workflow, reconcile the canonical status contract, completion semantics, schema evolution and sync rules; do not maintain independent competing status/completion values.
- Confirmed visual rule: no nested cards. Board columns are unboxed layout groups; task cards may sit within them. See `docs/DESIGN.md`.

- Create, edit, complete, reopen and soft-delete work; retain module, category and due date.
- Confirmed: optional due time with minute precision, default `23:59`, and administrative work support. Description, subtasks and links remain proposed additions.
- Allow unassigned/general work so capture does not require setting up a module.
- Store recurrence rules separately from occurrences, with a stable occurrence key derived from the series and scheduled date/instance.
- Define daily/weekly/alternate-week/custom teaching-week recurrence as separate scope decisions.
- Never create duplicate occurrences when two devices generate the same series offline.
- Support edit-this-occurrence versus edit-future-series; preserve already completed occurrences.
- Define skips, exceptions, end conditions, semester breaks and changes of due time/timezone.
- Generate upcoming occurrences locally when opened; do not require an always-running server scheduler.
- Reminder delivery is a separate capability from recurrence and requires platform-specific validation.

### 6.3 Authored notes

- An actual writing editor with durable local autosave and links to modules, work and applications.
- Confirmed features: visual editing usable without syntax knowledge, plus raw Markdown access; tables, fenced code blocks, equations, images and checklists. Recommend toolbar/slash-menu insertion and keyboard Markdown shortcuts. Tiptap/Markdown/Yjs is selected; preserve the supported round-trip subset and validate source-mode merging before integration.
- Keep note title/metadata separate from the mergeable document body.
- Confirmed organisation: module-scoped folders containing notes, plus a general notebook; tags and backlinks can be deferred.
- Preserve competing edits and offer recovery history; do not save the entire editor document using ordinary last-write-wins.
- Support phone reading and editing even if long writing is primarily desktop.
- Use a documented Markdown dialect: proposed CommonMark with GFM tables/task lists and agreed math delimiters. Use the Tiptap/Markdown/KaTeX decisions and dollar-escaping checks in `docs/plan/editor-spike.md`; finalise syntax highlighting and persisted body contracts during integration. Module folders and a general notebook are agreed; tags/backlinks are deferred. Search depth and export formats remain open.
- Treat pasted images as managed attachments, not unlimited embedded base64 in note records.

### 6.4 Files

- Keep uploaded files distinct from authored notes; permit links to multiple entities without duplicating the bytes.
- Retain PDF/image basics, metadata, search/filter, rename and delete.
- Decide broader formats, maximum size and in-app preview versus external open.
- Support pin/download for offline use, cache size management and clear unavailable-offline states.
- Preserve file versions on replacement rather than blindly overwriting a binary edited elsewhere.
- Use resumable uploads for larger/interrupted transfers; show pending/failed state and retry.
- Keep referenced binaries until recovery/retention rules permit deletion.
- The initial PDF workflow is accepted: external annotation followed by explicit re-import as a new attachment version. Android handoff details still need validation. Verify writable content-URI/Storage Access Framework behaviour for supported editors; opening a file does not guarantee changes are returned. The browser needs a download/edit/re-upload fallback. Preserve the original, avoid promising automatic write-back, and test cancellation, save-as and multiple edited copies. Built-in annotation remains future scope.

### 6.5 Internship applications

- Proposed record: company, role, job URL, location, deadline, stage, applied date, next action and optional notes.
- Proposed stages: saved, preparing, applied, assessment, interview, offer, rejected, withdrawn; confirm fixed versus custom stages.
- List and board views can share one dataset; decide which ships first.
- Attach resume/cover-letter versions and interview preparation notes.
- Allow multiple interviews/actions per application, with calendar/home visibility.
- Keep applications independent of the active academic semester unless explicitly linked.
- Begin with manual entry; automatic job-site or email ingestion is separate later scope.

### 6.6 Customisable home

- Confirmed widget structure: one unboxed section per tool/feature, with its title, a button opening its feature page and the content. Use spacing to distinguish widgets rather than enclosing cards, borders or shadows. Confirmed component name: HomeWidget; it belongs to the Home feature, not the shared component library. Exact action styling, spacing and each feature's content layout remain open. Implement it during Home feature work, not M02 shared-component work.
- Planned Home-owned files: `src/features/home/components/HomeWidget.tsx` and colocated `HomeWidget.module.css`. Proposed props are title, destination and supplied content. Use a labelled semantic section with an associated heading and a button-styled navigation link with an accessible destination name. Settle heading level, action label/icon and spacing before implementation.
- HomeWidget acceptance: two adjacent sections remain unboxed and distinguishable through spacing; long titles do not overlap the minimum 48×48 action target; keyboard navigation and heading hierarchy work; feature owners supply content and data. Its shell does not fetch records, calculate task/timetable state or implement layout persistence. Feature content may contain cards because the widget itself is unboxed.
- Proposed task summary on Home remains unapproved: compact summary/status counts opening the full board without an embedded tab bar. Preserve the full-board mobile behaviour in §6.2; do not infer the widget's task layout from it.

- Confirmed: users can customise the home by reordering its sections/items.
- Confirmed default: include a Timetable widget in the initial home arrangement. Notes has a dedicated bottom-navigation destination; timetable does not need one. Keep the full timetable reachable through More apps and allow the widget to open it. Default inclusion does not imply the widget is permanently locked or non-removable; removal controls remain to be designed.
- Support two home entry types: full widgets with feature summaries/actions and quick links that open a feature. Keep presentation type separate from feature identity so a quick link and widget can refer to the same feature without duplicating its domain state.
- Proposed editing controls: choose/add/remove entries and reset-to-default; these details are not individually confirmed. Preserve the user's order across reopen; device-specific versus shared order remains open.
- Candidate full widgets: today's timetable, overdue/upcoming work, quick-add, application actions, recent notes, study time/city, assessment summary, and future shuttle arrivals if that provider is validated. Only offer live widgets for implemented features with available data.
- Quick links open the same feature views exposed in More apps. A feature does not need a full widget to be available as a shortcut.
- Make reordering usable by touch and keyboard, with a non-drag alternative; the exact control design remains open.
- Decide whether resizing and arbitrary layouts are necessary; mobile can use an ordered stack.
- Proposed: sync widget selection while keeping device-specific layout differences. Avoid desktop column settings breaking mobile.
- Derive counts and summaries from canonical records instead of syncing duplicate totals.

### 6.7 Syllabus parsing and assessment tracking

- Candidate syllabus inputs are PDF, images and pasted text; formats remain to be agreed.
- Extract proposed module details and assessment components with percentages; dates/recurrence only when explicitly present.
- Preserve source references/excerpts or page numbers where practical so users can verify suggestions.
- Always review before committing; missing or ambiguous values remain missing and flagged.
- Warn about totals that do not equal 100%; do not silently rescale. Support legitimate nested groups, optional components and drop-lowest rules only when their semantics are implemented.
- Store weighting separately from scores. Distinguish weighted percentage progress from institution-specific final letter grades/GPA.
- Commit an accepted import as a recoverable grouped action, linked by an import ID and idempotent record IDs; partial sync must not leave invisible orphan data.
- Keep manual component entry available offline and when AI quota is exhausted.

### 6.8 Study, city and grades

- Retain study timer/history, ratings, totals and streaks as candidate carryovers.
- Persist timer state safely through backgrounding/restart; define whether overlapping sessions from different devices are allowed and how totals treat them.
- Scope study sessions across semesters as before unless the user chooses otherwise; optional module linkage can provide context.
- If retaining the city, derive deterministic growth from stable session/event IDs or sync explicit reward events. Independent random reconciliation on two devices must not double-spend rewards or overwrite cities.
- Preserve semester/cumulative GPA and S/U semantics where selected; grading schemes must be explicit rather than equating every university with NUS.
- Never automatically convert a syllabus percentage to a final grade where the institution's grading policy is unknown.

### 6.9 Shared usability

- Light/dark theme, accessible contrast, keyboard operation and mobile screen-reader support.
- Quick capture and contextual actions with sensible defaults; avoid mandatory setup for every small task.
- Search across agreed metadata and downloaded content, with clear limitations for undownloaded files/PDF text.
- Recovery bin, export/import, storage usage and understandable error states.
- Guided onboarding that can be skipped and revisited. Core non-AI functionality works locally without Google sign-in; Drive sync is opt-in. AI parsing still requires connectivity and an agreed service authentication policy.

### 6.10 Semantic note search — future expansion

- Search all of the user's authored notes by meaning, including across modules, folders and semesters; filters can narrow the scope. No cross-user corpus or content sharing.
- Keep ordinary keyword/title search in the core release. Semantic search supplements it later and must not block note writing or sync.
- Return matching passages with note titles/context and links to the source. Question answering/generated summaries are distinct features, not implied by semantic search.
- Future design should compare local embeddings/indexing against hosted services for cost, privacy, initial downloads and Android/browser performance. No paid vector database or embedding service is selected or required now; offline availability depends on the eventual model/index design.
- Keep a clean note-text extraction boundary and stable note IDs now. Later chunk by document structure, update affected chunks on edits, and remove deleted content from active results. Search indexes are rebuildable derived data; do not sync an embedding vector on every keystroke or let index state determine canonical note state.
- Define whether old revisions, recovery copies, PDF text and OCR belong in the searchable corpus during that future phase. Default proposed scope is current nondeleted authored notes, with clear indexing/download status.
- Validate retrieval quality against representative student queries before claiming useful semantic matching. Choose model, language support and storage limits at that time.

### 6.11 Internal shuttle buses — future expansion

- Add an internal campus shuttle-bus feature, initially investigating NUS. This is future scope and must not delay core offline/sync, academic or notes work.
- The user's expectation is that a NUS API may be available. The [official NUS shuttle page](https://uci.nus.edu.sg/campus-life/campus-services/transportation/internal-shuttle-bus/) confirms route information and live bus functionality in uNivUS, but the research for this update has not established a supported public API contract for third-party use. Do not assume older NextBus endpoints remain valid or promise live arrivals before validating current access.
- During that future phase, verify provider documentation/access conditions, required credentials, data freshness, usage limits and behaviour in browser/Android. Do not ship private embedded credentials or make account/scraping assumptions from an undocumented endpoint.
- Candidate feature scope: stop/route browsing and upcoming arrivals; maps, live vehicle positions, favourites and routing are separate options to prioritise later.
- Make the implemented feature reachable through More apps and eligible for a home quick link. A full arrivals widget is a candidate, not an additional promise of API capabilities.
- Clearly distinguish cached routes/stops from live estimates, show last update time and handle offline/provider failure without presenting stale predictions as current.
- Isolate institution/provider-specific integration so other campuses can be added later; do not store constantly changing public arrival data in personal Drive sync. User preferences such as favourite stops can be considered separately.

## 7. Local database and domain model

Google Drive is the cloud transport/storage, not the local query engine. Use a local transactional database to power screens and offline edits.

High-level record layout (initial discussed-record schemas are in `docs/schemas`; remaining records and protocol contracts are still to be designed):

| Entity | Purpose / important links |
|---|---|
| Workspace/profile | Local/account identity boundary, schema/protocol version |
| Handbook | One semester: year, term dates, calendar rules and education/grading context |
| Module | Stable ID, code/name, semester ID, credits and colour |
| Academic calendar | Explicit institution/year/term/programme identity, teaching-week mapping, classified periods, provenance and manual corrections |
| Timetable / Slot | One semester-wide timetable containing slots; each slot references a module and describes day/time and recurrence |
| Work item | General/academic work; optional module, series/occurrence and assessment links |
| Recurrence series | Rule, timezone/date policy, start/end and exceptions |
| Assessment component | Module, weight, optional parent group, score and source |
| Note metadata/body | Title and entity links; separate editor document identity |
| Notebook | One per module plus a general notebook; contains root notes and folders |
| Note folder | Name, parent folder and module scope, or general-notebook scope |
| Attachment/version | Binary identity/hash, MIME, size and remote/local availability |
| Content link | Typed relationships between notes, work, files and applications |
| Application/action | Internship record, stage history, interviews and next actions |
| Study session / reward event | Session times/duration/rating and stable city-growth input |
| Grade result / grading scheme | Semester/module result and explicit calculation policy |
| Home/preferences | Shared choices plus device-specific presentation preferences |
| Sync operation/outbox | Durable pending upload, IDs, causal information, retries |
| Sync cursor / conflict / tombstone | Per-account discovery progress, unresolved values, recoverable deletion |

Common records need globally unique IDs and schema versions. Record edit-order metadata per changed field/operation rather than relying on a whole-record `updatedAt`. Store deadlines as fixed instants plus originating date/time and IANA timezone; resolve the `23:59` fallback in the input timezone and render in the current viewer timezone. Keep attachments and local binary caches out of JSON entity payloads.

Keep local data partitioned by workspace/account; never upload one Google account's pending operations to another account. The first connection of an existing local workspace requires an explicit merge/copy decision, with a backup.

### 7.1 Confirmed modelling decisions

- A module record represents an enrolment in a particular semester. Taking the same course in a later semester creates a new module ID; code/name are labels, not foreign keys. A shared course catalogue is optional future work, not a core dependency.
- Each semester has one semester-wide `Timetable`; its slots are separate `Slot` records with a required `timetableId`. `Slot` is the domain name for the previously proposed class-session record; each slot references a module in that semester. Modules do not each own a separate timetable. Logical containment does not require storing all slots in one nested payload or Drive file.
- Naming/scope clarification: `Handbook` is the semester container (`handbook.schema.json`); modules and timetables reference `handbookId`. Module notebooks, folders and authored notes inherit that handbook context through their existing references. Switching handbooks switches the visible module notes, not their identities or stored ownership. Keep older notes for a possible later all-notes view; this does not add that view to core scope. The general notebook/inbox remain outside module-handbook filtering. `appDataId` identifies the complete isolated local/account collection across handbooks, not a handbook or Google account ID.
- Use ID-based canonical records (option 1) with shared queries returning resolved related records where useful (option 3). A task has its own stable `id` and an optional `moduleId`; general tasks have no module. IDs identify relationships across saves/devices; names and codes remain editable labels.
- Centralise relationship lookups in shared queries rather than repeating them in components. A resolved result such as `TaskDetails { task, module }` is a read model, not another canonical record or sync payload. A future React hook may expose it and subscribe to local changes; no hook/query framework is selected. Apply edits through explicit domain/repository operations. Do not add a second mutable object graph of all records or automatic object-mutation persistence.
- Retain the agreed notes structure: module notebooks plus a general notebook, nested folders and root-level notes; each note has separate metadata and a mergeable document body. A note belongs to one notebook and optionally one folder in that same notebook. Folder parents stay in the same notebook and must not form cycles. Attachments have stable logical identities and immutable content versions; links may reuse an attachment without copying bytes.
- Treat a deadline as one logical structured value: absolute instant, originating IANA timezone and entered local date/time. Validate and change these together, including conflict resolution; never merge their constituent fields into an inconsistent deadline. Apply the omitted-time default of `23:59` in the originating timezone.
- Represent recurring class sessions using local start/end times, timezone, recurrence/week selections. Calculate dated occurrences against the applicable academic calendar rather than storing a second independently editable copy of every occurrence.
- Merge independent structured fields, retain alternatives for competing values and use the selected mature text-merging integration for note bodies. Note metadata and body have separate responsibilities; scalar LWW must not replace a whole authored document.
- Preserve deletion markers and recoverable concurrent edits. Ordinary views keep the record deleted; restoration is deliberate. History cleanup requires a validated stale-device/rebootstrap protocol.
- Keep parsing results as review drafts, separate from accepted canonical records. Acceptance has a stable import identity so retries cannot duplicate tasks, modules or sessions; preserve source evidence and surface ambiguity.
- Add GPA, study sessions, internship tracking and recurring-task records in their selected later phases. Their appearance in the entity inventory above does not authorise core-release implementation.

Proposed physical organisation: separate local collections linked by IDs, with current user records, sync/recovery records and device/cache records kept distinguishable. Attachment bytes belong in a managed binary store. A logical collection does not imply one Drive file. Selected-semester state is a preference; the deadline calendar is derived from tasks, not a second editable deadline store. SQLite and Tiptap/Yjs are selected; persisted body envelopes and final table/index definitions remain open.

Naming decision: use `ContentLink` (`content-link.schema.json`) for additional typed associations between content records. `appDataId` is the enclosing `AppData.id`; it identifies all handbooks and general content in that collection. The AppData aggregate is shown in `docs/diagrams/app-data.md` and defined by `docs/schemas/app-data.schema.json`: flat typed collections of current canonical records, with child `appDataId` equal to root `id`. Module/general task and notebook views are derived from these shared collections. Referenced content, sync/recovery history and device preferences are separate; the aggregate is not an ordinary sync upload unit or complete backup.

Domain class diagrams and the record/query design view now live in [docs/diagrams](../diagrams/README.md). Versioned JSON storage contracts live in [docs/schemas](../schemas/README.md).

### 7.2 Storage schema contracts

JSON Schema Draft 2020-12 is selected for the discussed JSON storage records in `docs/schemas` (initial schemaVersion 1). These describe the AppData collection aggregate, canonical record payloads and embedded deadline values, not database tables/indexes or the sync protocol. AppData provides an overarching JSON representation without requiring whole-collection saves/uploads for ordinary edits. Extend contracts incrementally as more domain details are agreed.

Keep these schemas as the maintained source for JSON record shapes; derive TypeScript types where supported rather than duplicating definitions manually. No runtime validator or type-generation tool is selected. Dataset/account binding, academic-calendar details, editor/CRDT bodies, sync operations/checkpoints/tombstones, recovery history and device caches still need their own contracts before implementation. The note-document schema currently specifies the content reference only; it does not validate editor state.

Structural validation must be supplemented by domain checks: referenced records and dataset scope, deadline instant/timezone consistency, valid session ranges, causal ordering, import deduplication and reset-generation rules. JSON Schema alone does not establish these behaviours. Validate note CRDT payloads through the selected library/format boundary; attachment bytes remain binary, with validated metadata/envelopes. Unknown future versions require preservation and an explicit compatibility path.

### 7.3 Connecting local-only data to existing Drive data — selected options

The user selected three connect-time options. There is one active cloud dataset per Google account for this app; do not create or expose separate cloud workspaces as an alternative to resolving the data choice. Account isolation and internal dataset identifiers remain necessary implementation details. Recovery snapshots are backups, not selectable parallel cloud workspaces. Detailed merge/undo mechanics below remain builder proposals where not explicitly settled.

- Distinguish a previously linked workspace temporarily operating without sync from an independently created local workspace. Preserve identity/history when sync is disabled; rejoining the same account/workspace should normally reconcile operations rather than import everything anew.
- Offer exactly three data actions: **Merge and sync** (combine local and Drive data, then enable sync), **Replace local with cloud and sync** (cloud becomes the device's active dataset), and **Replace cloud with local and sync** (device data becomes the account's active cloud dataset and subsequently reaches other devices). Cancel dismisses the flow and leaves local mode/data unchanged; it is not a fourth data strategy.
- Show counts and named replacement scope before the selected action. Pre-change recovery snapshots protect overwritten data without leaving a second active workspace. Replacement confirmation must cover notes, tasks, semester data and attachment references, not just the JSON records that happen to be downloaded.
- Cloud-to-local replacement must explicitly supersede the device's previous pending changes after backing them up; the old outbox must not immediately upload and undo the replacement. Local-to-cloud replacement needs a tested reset/generation protocol: other devices must recognise the replacement, adopt the new active dataset and retain/quarantine incompatible stale pending edits for recovery rather than silently repopulating cloud with the replaced data. Validate multi-device/concurrent replacements and interrupted publication; do not assume deleting remote files is a sufficient reset protocol.
- Fetch and validate remote state before preparing the plan; a failed request cannot mean empty Drive. Capture a local pre-merge snapshot and a recoverable remote baseline, accounting for referenced files. Show whether the recovery bundle is complete; do not claim binary recovery from metadata alone.
- Preserve stable IDs where records are genuinely from the same lineage. Use known causal history for automatic reconciliation and the agreed scalar LWW/text merging policy. Matching IDs alone without reliable provenance/history are not sufficient to assume compatible editor CRDT histories.
- Independent records default to keeping both. Suggest, rather than silently apply, likely matches for semesters/modules based on institution, year, term and code. Do not delete a task or note merely because its title/content resembles another. Candidate matches must include parent context; remap references only after a match is accepted. Binary hashes may deduplicate storage without collapsing distinct logical attachments.
- A missing record is not a deletion. Only a valid deletion operation/tombstone in a known history can carry deletion semantics. A local-only workspace cannot establish deletions of cloud records it never observed.
- Preview counts of additions, proposed matches, conflicts and unavailable attachment bytes. Expose meaningful differences and allow the user to keep separate records. This is deterministic reconciliation with optional matching suggestions, not AI deciding which work to discard.
- Assign a merge/import operation group ID and stable output IDs. Persist its plan/progress locally, and make repeat confirmation/retries idempotent. Handle partial remote publication and fresh remote edits without a multi-file Drive transaction assumption.
- Offer **Undo merge** as compensating operations scoped to that merge group, with a preview. Remove merge-added records only when safe; restore merge-changed fields only if they have not subsequently changed, otherwise retain/show the competing edits for review. Preserve later work from this and other devices. Do not restore an old whole-workspace snapshot over newer edits or erase the operation log.
- A local pre-merge restore and a synchronised undo are different actions. Ensure the user knows whether reversal affects only this device or propagates through Drive. Keep the recovery bundle until the agreed retention period even after sync succeeds.
- Initial validation: all three selected actions and cancellation, same-dataset rejoin, independent local-data merge into the single cloud dataset, ambiguous module matching, missing versus deleted records, conflicting note identities, partial uploads/retry, interruption/restart, repeated merge, undo after subsequent edits on another device, pending outbox after local replacement, and stale-device return after cloud replacement.

## 8. Synchronisation architecture

The maintained protocol direction is [sync-contracts.md](../schemas/sync-contracts.md). It is agreed in direction, unimplemented and subject to the validation below; do not duplicate its evolving wire shapes here.

### 8.1 Required properties

Atomic record/outbox saves; stable operation identity; idempotent replay; local reads; no network inside local transactions; deterministic convergence under shuffled/duplicate delivery; retained structured alternatives; safe unknown-version handling; account isolation; no multi-file Drive transaction assumption. Failed/unauthorised reads never mean empty cloud data.

### 8.2 Selected protocol direction

Immutable bounded change batches plus disposable checkpoints/documents (selected 17 November). Accepted 22 November: hybrid logical clocks, multi-value structured-field registers, child-owned slot membership, lifecycle delete/edit recovery, per-note Yjs documents with explicit revisions and garbage collection on, one operation stream plus per-note snapshots. Keep all recovery/history data during M04 testing; choose retention before cleanup. Mutable per-record protected writes remain a fallback only if evidence requires revisiting the selected direction.

### 8.3 Merge rules

Independent fields merge. Concurrent values use the highest immutable edit-order head, retain alternatives and show a small warning; matching values need no unnecessary warning. Causally later edits supersede observed versions. Resolving names all competing heads. Deadlines are atomic values. Reconnect/upload never changes edit order. Clock skew can affect a concurrent winner; it cannot be claimed to reveal real-world chronology.

Yjs merges note text; scalar LWW must not replace note bodies. Source-mode editing must use a validated change path and preserve incoming edits/recovery. Deletion wins in ordinary views, preserves a concurrent edited copy and requires deliberate restoration. Binary conflicts retain versions.

### 8.4 Drive discovery and lifecycle

Validate app-data scope, bootstrap baseline/listing/change replay, pagination and token recovery against real Drive. Identify files by logical IDs/versioned metadata, not names. Save each remote page and cursor atomically; retries are safe. Persist batch identity before upload and handle ambiguous creation responses by deduplicating operations. Run bounded passes on open, foreground, reconnect and manual refresh; back off on failures without blocking local work. Revoked access and full Drive need distinct actionable states.

### 8.5 Recovery and checkpoints

Generations/reset descriptor publication, concurrent replacements, stale pending writes and rebootstrap still need proof. A returning old device must preserve/quarantine pending work rather than undo a cloud replacement. Checkpoints are caches until coverage is verified; do not remove authoritative operations, tombstones or referenced bytes without validated retention/stale-device rules. Keep app-visible recovery periods separate from protocol retention. Measure history/bootstrap growth before release; missing checkpoints must not reset the dataset.

### 8.6 Conflict examples / acceptance cases

| Scenario | Required outcome |
|---|---|
| Phone adds assignment; desktop adds another | Both exist after sync |
| Phone completes work; desktop edits its deadline | Both field changes survive |
| Both change the same deadline differently | Last write wins automatically; small warning exposes retained alternative; calendar uses winner |
| Three devices edit from different bases | Same eventual state/conflicts regardless of replay order |
| Two devices edit a note offline | Text changes merge using the chosen model; history permits recovery |
| Delete on one device; edit on another | No silent data loss or accidental resurrection |
| Same upload retried after an unknown response | One logical operation/occurrence/reward is applied |
| Crash after local save but before upload | Pending change survives restart |
| Crash halfway through remote page application | Replay is safe; cursor never skips unapplied data |
| Two tabs write on one device | Local transaction/sequence allocation remains correct |
| Device clocks are days apart | Deterministic convergence and retained alternatives; test/document limits of time-based winner selection |
| Access revoked or Drive full | Local edits remain saved; actionable sync status appears |
| Old device reconnects after format upgrade | Unsupported data is not overwritten; update/rebootstrap path is explicit |

## 9. Offline behaviour and durability

Tasks and note text save/read locally. Attachment bytes download on demand and may be pinned per file/module; offline additions save bytes and metadata locally when space permits. Missing bytes must be shown as unavailable offline. Parsing requires internet and a manual fallback. An unseen cloud dataset needs an initial online download.

Browser cold startup needs an app shell and safe update strategy; Android already bundles assets. Browser storage clearing/eviction and app removal can erase local data. Auto Backup is disabled. Local persistence and Drive sync are not guaranteed independent backups. Status must distinguish saved locally, pending, syncing, reconnect/error and conflict review; a successful upload says nothing about whether every other device has caught up.

## 10. Cost, accounts and deployment

Use minimal Drive permissions and isolate account credentials/outboxes. Hidden app-data is the sync direction; visible user-managed files would need a separate permissions/design decision. A fresh protocol namespace must not touch legacy files. Hosting, release channels, free-tier limits and public-scale costs remain open. Browser hosting must support the SQLite isolation headers and the selected OAuth flow together.

Gemini developer secrets stay server-side. The parsing service needs request/type/size/rate limits and visible online submission; it is independent of personal Drive sync. Do not add mandatory Google sign-in to parsing or promise unlimited free service.

## 11. Privacy and recovery

Validate untrusted imports, Markdown/URLs, sync versions, references and sizes. Keep private text/files/tokens out of routine logs. Drive permissions do not imply end-to-end encryption. Define sign-out/local clearing, recovery retention and any export/restore package before exposing destructive controls. Exports need a versioned manifest and referenced bytes or an explicit missing-file report. Undo must preserve subsequent edits rather than restore a stale whole-workspace snapshot.

## 12. Proposed code organisation

Shared component specifications live in `docs/DESIGN.md`. This is a starting map for a React-web implementation, not scaffolding to create now.

```text
src/
  app/                 routing, startup, providers and responsive shell
  features/
    home/              HomeWidget, widget registry, preferences and summary views
    semesters/         semester/module management
    timetable/         schedule views, editing and import review
    tasks/             TaskCard, board/details, capture and recurrence UI
    notes/             editor, library navigation and history
    files/             uploads, previews and offline downloads
    applications/      pipeline, application details and actions
    assessments/       weights, scores and syllabus review
    focus/             timer, history and city presentation
    grades/            results and GPA presentation
    settings/          sync, appearance, export and recovery
  domain/              shared models and pure business rules
  data/                transactional local repositories and migrations
  sync/                protocol, merge, outbox, discovery and recovery
  integrations/
    google/            OAuth and Drive API transport
    parsing/           AI request adapter and result validation
  platform/            files, connectivity, notifications and lifecycle
  components/          existing shared accessible UI components
tests/
  sync/                multi-device simulations and crash/retry tests
  integration/         local database, import and transport contracts
  e2e/                 phone and desktop journeys
```

Component ownership: keep product-neutral UI in the existing `src/components` directory (Button, fields, Checkbox, Switch, RadioGroup, Dialog, ActionMenu, Tabs, StatusBadge, InlineNotice and loading primitives). Keep feature-aware compositions in `src/features/<feature>/components`, with colocated CSS Modules. `HomeWidget` is Home-owned; `TaskCard` is Tasks-owned, even when shown on Home, in a module or in a calendar context. Reuse a feature-owned component through an intentional feature boundary instead of copying it or moving it into shared UI solely because another screen consumes it. Keep domain rules and data access outside presentation components; cross-feature composition must not produce circular feature imports. Do not create a generic abstraction until unrelated features demonstrate a common need. This is a responsibility map, not a request to scaffold or move existing files.

UI calls feature services/repositories, never Drive directly. The sync engine must be testable without React and with a fake transport. Keep domain rules shared across any wrappers.

## 13. Delivery sequence and gates

[timeline.md](timeline.md) is the single milestone checklist: M01 visual foundations; M02 accepted shared components; M03 feasibility/contracts; M04 validated local-first sync; M05 shell/modules; M06 tasks/calendar; M07 timetable/breaks; M08 parsing; M09 files; M10 notes; M11 connected Home/recovery; M12 release acceptance. Later work is separately prioritised there.

M03 remains in progress. Do not restart completed component/editor comparisons or expand product features before the persistence/sync gate is proven. Each authorised increment needs focused implementation and evidence, not scaffolding of the whole roadmap.

## 14. Verification

Use REQUIREMENT IDs and milestone exits to trace acceptance. Test atomic save/restart/migration failures; two-tab and multi-device concurrency; duplicates/reordering/clock skew; interrupted upload/page/reset; stale-device return; unknown versions; revoked access and full storage. Add representative deadline/timezone, week/break, editor round-trip/IME/concurrent source, binary transfer and recovery cases as those features arrive. Measure budgets before making numeric performance claims. Browser screenshots do not establish Android lifecycle, keyboard or screen-reader acceptance.

## 15. Open decisions and next action

**Next: isolated M03 sign-in/Drive spike**, using the Google Cloud clients recorded in TIMELINE. Prove browser auth alongside COOP/COEP and Android native auth with a reviewed adapter, app-data create/read/list/change discovery, pagination/cursors, retries, revoked access and account isolation. Do not build the full sync engine in the spike.

Before M04, finalise operation/body/conflict/tombstone/reset envelopes and simulate convergence/replacement failures. Outstanding acceptance also includes physical-device storage, in-flight termination/upgrades, editor keyboard scrolling and real composition-language input. Samsung Keyboard remains deferred until suitable hardware is available.

Before affected feature work: settle canonical task status versus the current boolean schema; board-setting sync scope and sorting; mobile calendar overlay; break/week mapping and overnight lessons; source-mode merge method; attachment stores/limits; sign-out and retention; supported matrix and budgets; parsing hosting/limits. Wider screen design stays open even though shared components were accepted.

Later: home layout/editing/sync and delivery priority; syllabus formats/assessment rules; recurrence/reminders; internship stages; GPA/study/city semantics; semantic search model/privacy/offline scope; shuttle API access and feature scope; optional desktop packaging/encryption. No unanswered question implies approval.

## 16. Evidence and source boundaries

- Current implementation/setup: README and source; selected responsibility layout: [architecture](../diagrams/architecture.md).
- Maintained record/domain contracts: [schemas](../schemas/README.md) and [diagrams](../diagrams/README.md). These are separate from prototype SQL records.
- Historical validation and editor carry-forward details: [SQLite](sqlite.md) and [editor spike](editor-spike.md).
- The old repository review in §2 is historical static evidence. Provider capabilities, auth, quotas, licences and deployment constraints must be rechecked during implementation; this cleanup does not revalidate external services.
