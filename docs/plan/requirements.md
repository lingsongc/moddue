# Moddue Requirements Checklist

Updated: 25 November 2026 (Asia/Singapore). Tracked acceptance checklist.

This file owns acceptance criteria; docs/plan/plan.md records decisions and architecture, docs/plan/timeline.md owns delivery order, and docs/DESIGN.md owns visual rules. Current app: minimal SQLite title-and-Save prototype plus shared components and Capacitor wrapper. Tiptap/Markdown/Yjs and the sync contract direction are selected but unimplemented in the app. See docs/plan/sqlite.md and docs/plan/editor-spike.md for historical evidence and limits. Prototype success does not mark full product requirements accepted.

## How to use this checklist

- `[ ]` means not yet implemented and verified; tick only when evidence supports acceptance.
- **Core** means the priority release: sync/conflicts, timetable parsing, tasks, deadline calendar, module separation and notes, with necessary files/offline support.
- **Later** means explicitly deferred or lower priority; it is not a core-release gate.
- **Proposed / open** identifies a suggested acceptance detail or a decision still needing review. These must not silently become confirmed requirements.
- Requirements marked as safety/quality criteria express how the agreed features should behave. Specific retention periods, size/performance limits and compatibility matrices remain open until defined.
- No content sharing between users, no legacy-data import and no requirement to sync while the app is closed. Existing-app behaviour is reference material; it does not automatically become first-release scope.

## Functional requirements — core

### FR-01 Platforms, startup and modes

- [ ] FR-01.01 Provide a responsive browser application usable on desktop and mobile screens.
- [ ] FR-01.02 Provide an Android APK sharing the browser application's feature/domain implementation; Capacitor is selected, with full product/platform acceptance still required.
- [ ] FR-01.03 Allow local-only use without Google sign-in; save and edit data without an internet connection.
- [ ] FR-01.04 Allow optional Google connection to enable cross-device Drive sync.
- [ ] FR-01.05 Maintain exactly one active cloud dataset per Google account for this app; do not offer parallel cloud workspaces.
- [ ] FR-01.06 Retain local data and existing cloud data when account connection fails or is cancelled.
- [ ] FR-01.07 Keep each Google account's records, credentials and pending changes isolated; never upload one account's pending edits to another.
- [ ] FR-01.08 Provide understandable onboarding and account/sync controls without requiring completed timetable setup before capturing general work.
- [ ] FR-01.09 Provide bottom navigation in this order: Home, Calendar, Add task, Notes, More apps. Notes is the selected fourth destination; desktop adaptation remains a design decision.
- [ ] FR-01.10 Make More apps a directory of all available Moddue features, including those without a fixed navigation slot or home entry. Do not present unimplemented roadmap features as functioning apps.
- [ ] FR-01.11 Open task creation from Add task; use the dedicated Add task page; detailed return behaviour remains a design decision.

### FR-02 Offline editing and sync

- [ ] FR-02.01 Save task, timetable, module and note changes locally before attempting cloud upload.
- [ ] FR-02.02 Keep editing enabled through brief or prolonged connection loss in both local-only and synced modes.
- [ ] FR-02.03 Preserve locally saved work and pending operations through app/tab restart.
- [ ] FR-02.04 Resume sync when the app opens, returns to the foreground or reconnects, and provide manual refresh/retry.
- [ ] FR-02.05 Show distinct local-save, pending-sync, syncing, reconnect-required, failed and up-to-date states without blocking ordinary work.
- [ ] FR-02.06 Sync structured records/changes independently rather than replacing a single all-application JSON file on each edit.
- [ ] FR-02.07 Preserve both devices' independent additions and changes to different fields.
- [ ] FR-02.08 Allow cached timetable/work/note reads offline; clearly identify attachment bytes that still need downloading.
- [ ] FR-02.09 Support offline reopening after installation/initial caching on the selected browser/PWA and APK targets; first-ever cloud download still requires connectivity.
- [ ] FR-02.10 Disable cloud transmission in local-only mode while continuing local editing. Retain enough identity/history to distinguish rejoining a previously synced dataset from merging unrelated local data.

### FR-03 Conflict behaviour and recovery

- [ ] FR-03.01 Automatically select the last write for genuinely competing structured-field values using the agreed deterministic edit-order policy; upload/reconnect must not restamp the original edit.
- [ ] FR-03.02 Display a small nonblocking warning exposing the alternative value when competing structured values differ.
- [ ] FR-03.03 Preserve alternative values for inspection/recovery; allow a user to restore an alternative as a fresh change.
- [ ] FR-03.04 Accept matching concurrent values without unnecessary conflict prompts and retain independent-field changes together.
- [ ] FR-03.05 Apply the winning deadline to ordinary task/calendar display while retaining the alternative through the warning.
- [ ] FR-03.06 Automatically merge concurrent authored-note text changes using a proven merge integration, with recovery history.
- [ ] FR-03.07 Keep deletion as the normal visible state when it conflicts with an offline edit; retain a recoverable edited copy and show a warning.
- [ ] FR-03.08 Require deliberate restoration rather than allowing stale devices to resurrect deleted records automatically.
- [ ] FR-03.09 Provide application-level deletion recovery rather than relying on Drive trash for hidden app-data files.
- [ ] FR-03.10 Preserve conflicting binary versions instead of pretending PDF/image bytes can use text merging.

### FR-04 Connecting existing local and cloud data

- [ ] FR-04.01 Offer **Merge and sync** to combine local and cloud records and enable sync.
- [ ] FR-04.02 Offer **Replace local with cloud and sync** to make cloud data active on the device.
- [ ] FR-04.03 Offer **Replace cloud with local and sync** to make local data the account's active cloud dataset and propagate that replacement.
- [ ] FR-04.04 Allow cancellation, leaving local mode and its data unchanged.
- [ ] FR-04.05 Present meaningful counts, replacement scope and conflicts before confirmation; never interpret failed remote retrieval as empty cloud data.
- [ ] FR-04.06 Capture recoverable pre-change data without creating a second active cloud workspace; state clearly if attachment bytes are missing from a backup.
- [ ] FR-04.07 Reuse reliable shared IDs/history for related records; keep unrelated records rather than silently deleting apparent duplicates based only on titles.
- [ ] FR-04.08 Treat missing records as distinct from explicit deletions; do not infer deletion of records never observed locally.
- [ ] FR-04.09 Make repeated confirmation/retries safe, without duplicate imports or partially published replacement becoming the final accepted state.
- [ ] FR-04.10 Supersede the old device outbox when replacing local data so it cannot immediately overwrite the chosen cloud dataset.
- [ ] FR-04.11 Recognise cloud replacement on other devices; retain/quarantine incompatible pending edits for recovery instead of silently reintroducing replaced content.

### FR-05 Semesters and module separation

- [ ] FR-05.01 Create and manage multiple academic semesters/terms with academic year, dates and calendar context.
- [ ] FR-05.02 Create/manage modules with stable identity and code/name; semester/module renaming must retain linked data.
- [ ] FR-05.03 Provide module-specific access to its timetable sessions, tasks, notes and files.
- [ ] FR-05.04 Provide an unassigned/general work inbox and a general notebook outside module folders.
- [ ] FR-05.05 Organise module notes into folders; do not require tags/backlinks in the core release.
- [ ] FR-05.06 Switch semester context without corrupting inactive semesters or unexpectedly hiding unrelated global records.
- [ ] FR-05.07 Allow useful manual setup without depending on any external academic data source.
- [ ] FR-05.08 Treat each module as a semester-specific enrolment with its own stable ID; taking the same course in another semester creates a separate record. Do not require a shared course catalogue.
- [ ] FR-05.09 Use Handbook as the name for the semester container. Scope module notebooks/notes to their module's handbook; switching handbooks changes the visible module notes without deleting/moving older notes. A future all-notes view is separate scope; the general notebook/inbox remain outside module-handbook filtering.

### FR-06 Timetable and parsing

- [ ] FR-06.01 Allow manual timetable entry/editing and image timetable parsing.
- [ ] FR-06.02 Present parsed sessions for review/correction before they become accepted timetable data.
- [ ] FR-06.03 Preserve module/subject, day, start/end time, location, session type, class/group number and visible recurrence/week information where present.
- [ ] FR-06.04 Support all seven days, including weekend classes; never discard a session because it falls outside Monday–Friday.
- [ ] FR-06.05 Preserve existing odd/even-week parsing support and provide a representation for explicit teaching-week selections.
- [ ] FR-06.06 Permit reviewed append/merge versus replacement of an existing timetable; avoid duplicates during retry/import.
- [ ] FR-06.07 Show a usable timetable with appropriate week/date navigation and distinguish teaching periods and breaks.
- [ ] FR-06.08 Use shared academic-week calculations so timetable and summaries agree.
- [ ] FR-06.09 Surface ambiguous/unsupported source details for correction rather than inventing values or silently dropping classes.
- [ ] FR-06.10 Retain manual entry and existing timetable access when parsing is unavailable, fails or exhausts quota.
- [ ] FR-06.11 Represent each semester with one semester-wide timetable containing slots; each slot has stable identity and references a module in that semester.

### FR-07 Academic break data

- [ ] FR-07.01 Obtain NUS breaks from the official NUS academic calendar where technically feasible; full NUSMods module/timetable import is not required.
- [ ] FR-07.02 Associate imported dates with institution, applicable programme/education level, academic year and term/calendar variant.
- [ ] FR-07.03 Record source provenance and verification/update information, and allow review/manual correction of imported dates.
- [ ] FR-07.04 Cache accepted break information for offline use; retain the last accepted dates on retrieval failure.
- [ ] FR-07.05 Distinguish recess/breaks, reading/exam periods and single-day exceptions rather than silently treating all labels identically.
- [ ] FR-07.06 Preserve user corrections when applying or refreshing break data. Per-class date cancellations and overrides are out of scope (user decision; `docs/plan/plan.md` §6.1).
- [ ] FR-07.07 Provide manual break setup if automated extraction/API retrieval is not reliable or available.

### FR-08 Tasks and deadline calendar

- [ ] FR-08.01 Add, edit, complete, reopen and delete work items.
- [ ] FR-08.02 Support academic categories and administrative work; allow module-linked and general tasks.
- [ ] FR-08.03 Capture a title and optional deadline date/time; allow undated work.
- [ ] FR-08.04 Default an omitted time on a selected deadline date to `23:59`, with minute precision and no seconds input.
- [ ] FR-08.05 Preserve the deadline's absolute instant and originating timezone; display it in the current viewer/device timezone, including date changes across midnight.
- [ ] FR-08.06 Do not alter the stored deadline or generate sync edits merely because the viewer changes timezone.
- [ ] FR-08.07 Make the entry timezone identifiable and handle imported times using their source timezone or an explicit confirmation when unknown. Exact input presentation remains a UI detail.
- [ ] FR-08.08 Filter/sort tasks by relevant module, category, completion state and deadline; identify overdue/upcoming work.
- [ ] FR-08.09 Display academic and administrative deadlines in the calendar; class timetable and unrelated personal events are outside the selected calendar scope.
- [ ] FR-08.10 Open the associated task from a calendar entry and keep task changes reflected in the calendar.
- [ ] FR-08.11 Allow quick capture from general/module contexts, prefilling the module where appropriate.
- [ ] FR-08.12 Change and reconcile a deadline's instant, originating timezone and entered local date/time as one logical value; prevent inconsistent combinations after concurrent edits.
- [ ] FR-08.13 Present tasks as a Kanban board with Not started, In progress and Completed. Enable In progress by default and allow it to be disabled for the whole board, leaving two columns. Show a confirmation dialog before automatically moving all In progress tasks to Not started; cancellation leaves the setting/tasks unchanged. Define setting persistence/sync scope before implementation.
- [ ] FR-08.14 Allow status changes without dragging and keep board status/completion consistent across task, calendar and home views. Reconcile the initial boolean-only task schema before implementation.
- [ ] FR-08.15 Open task details with edit options on task activation; offer deadline and module sorting without manual ordering. Define sort direction, tie-breaking and undated placement before implementation.
- [ ] FR-08.16 Open a large day-detail dialog from a calendar date cell, with date, previous/next day, deadlines and Add task. Task details replace the dialog body with Back. Add task opens the dedicated Add task page with the date prefilled; final mobile dialog presentation remains open.
- [ ] FR-08.17 Present the full mobile board as status tabs (three by default; two when In progress is disabled). Activate tabs by tapping/clicking or keyboard, not by horizontal panel swipes. Home widget adaptation remains a separate decision.
- [ ] FR-08.18 Support mobile task-card status swipes: right advances one active status, left goes back one, skip disabled In progress and stop at the ends without wrapping. Fast swipes or sufficient travel commit immediately; short slow swipes snap back without mutation. Define/test distance and velocity thresholds, vertical-scroll/tap discrimination and at-most-once commitment; retain non-gesture status controls.

### FR-09 Authored notes

- [ ] FR-09.01 Provide a visual editor usable without knowledge of Markdown or programming.
- [ ] FR-09.02 Offer raw Markdown access for experienced users alongside visual editing.
- [ ] FR-09.03 Support headings/basic text formatting, simple tables, fenced code blocks, equations, images and checklists.
- [ ] FR-09.04 Provide accessible insertion controls so a user can insert a table/checklist/image without typing syntax.
- [ ] FR-09.05 Limit formatting to the documented visual/Markdown-compatible subset; omit advanced table formatting initially.
- [ ] FR-09.06 Preserve supported content when switching visual/source modes; protect a prior revision and surface unsupported conversion rather than silently losing content.
- [ ] FR-09.07 Autosave note edits locally and keep writing functional offline on browser and Android.
- [ ] FR-09.08 Support reading and editing on phone as well as long-form writing on desktop.
- [ ] FR-09.09 Store pasted/inserted image bytes as managed attachments with recoverable references.
- [ ] FR-09.10 Provide module/general note organisation and keyword/title search over the agreed local content scope.
- [ ] FR-09.11 Preserve note links and recoverable history through rename, folder moves and concurrent text editing.

### FR-10 Files and PDF workflow

- [ ] FR-10.01 Upload, list, open, rename and delete supported files; PDFs and images are the initial baseline.
- [ ] FR-10.02 Link files to modules/notes/work without requiring duplicate binary copies for every link.
- [ ] FR-10.03 Fetch attachment bytes on demand and allow **Keep offline** per file or module.
- [ ] FR-10.04 Open pinned/downloaded bytes offline and explain when a missing file requires connectivity.
- [ ] FR-10.05 Accept an offline upload into local storage when space permits, then show pending upload/retry status.
- [ ] FR-10.06 Preserve progress/recovery on interrupted uploads, using an appropriate resumable transfer strategy for larger files.
- [ ] FR-10.07 Allow external PDF annotation and explicit re-import of the edited PDF as a new version, retaining the original for recovery.
- [ ] FR-10.08 Do not promise automatic external-editor save-back or built-in annotation in the core release.
- [ ] FR-10.09 Provide understandable download/cache status and controls; releasing cached bytes must not be presented as deleting the cloud attachment.

### FR-11 Parsing service

- [ ] FR-11.01 Use a fresh parsing integration/deployment rather than depending on the old project's proxy.
- [ ] FR-11.02 Allow initial small-scale parsing for local-only users without Google sign-in; parsing still requires internet access.
- [ ] FR-11.03 Show source preview/review, progress and actionable failure/quota states; keep manual entry available.
- [ ] FR-11.04 Prevent retries or repeated confirmation from duplicating an accepted import.
- [ ] FR-11.05 Do not submit an offline-selected source automatically without a defined user-visible retry/queue policy.
- [ ] FR-11.06 Keep parsed output as a review draft separate from accepted canonical records until confirmation, retaining source evidence and unresolved ambiguities.

## Functional requirements — later releases

### FR-L01 Requested deferred/lower-priority features

- [ ] FR-L01.01 Add recurring assignments after the core release, with independent completion, skips/exceptions and editing of one occurrence versus future series.
- [ ] FR-L01.02 Generate stable recurring occurrences without duplicates when different devices work offline.
- [ ] FR-L01.03 Add reminders after the core release; define supported platforms, permissions and closed-app behaviour in that phase.
- [ ] FR-L01.04 Provide confirmed home customisation through section/item reordering, supporting both full widgets and feature quick links. Delivery priority remains open; its placement in this later-release list does not establish a newly agreed deferral.
- [ ] FR-L01.05 Add internship application tracking, stages, deadlines and linked notes/files; detailed stage/action/UI scope remains open.
- [ ] FR-L01.06 Restore selected GPA functionality, including appropriate scheme, credits, semester/cumulative calculations and S/U semantics where applicable.
- [ ] FR-L01.07 Restore selected study-session timer/history/rating/progress features; decide city scope and overlap/reward semantics before implementation.
- [ ] FR-L01.08 Parse syllabus assessment components and percentages, with review, source evidence, incomplete/ambiguous weight handling and manual correction.
- [ ] FR-L01.09 Add in-app PDF annotation as future expansion; select highlighting/comments/drawing scope before implementation. Editing original PDF text is not implied.
- [ ] FR-L01.10 Add other universities and education levels, each with its own calendar/break rules rather than inheriting NUS rules globally.
- [ ] FR-L01.11 Add semantic search across the user's authored notes in all modules/folders/semesters, returning relevant passages linked to source notes.
- [ ] FR-L01.12 Keep keyword search available without semantic indexing; define local/hosted model, privacy, language, cost and offline behaviour before semantic-search implementation.
- [ ] FR-L01.13 Add an internal shuttle-bus feature in a future release, investigating NUS first; validate a usable current API/access contract before promising live data. Stops/routes/arrivals are candidate scope to settle in that phase.
- [ ] FR-L01.14 Expose the implemented shuttle feature through More apps and a home quick-link option; a full arrivals widget remains subject to provider capability/scope selection.
- [ ] FR-L01.15 Distinguish cached shuttle information from live arrivals and identify stale/unavailable data; do not present offline cached estimates as current predictions.

### FR-D01 Home behaviour — confirmed direction, delivery phase open

- [ ] FR-D01.01 Allow users to reorder home sections/items and retain the arrangement across reopen.
- [ ] FR-D01.02 Support full-widget entries showing feature content/actions in place and quick-link entries opening feature views.
- [ ] FR-D01.03 Route quick links to the same destinations accessible through More apps; a feature need not have a full widget to support a quick link.
- [ ] FR-D01.04 Offer usable touch and keyboard reordering, including a non-drag alternative; exact interaction design remains open.
- [ ] FR-D01.05 Keep widget summaries derived from canonical feature records rather than maintaining separate editable copies. Entry add/remove/reset, resizing and cross-device layout policy remain proposals/open decisions.
- [ ] FR-D01.06 Include a Timetable widget in the default home arrangement, with setup/import access when no timetable exists and access to the full timetable. Keep the timetable reachable through More apps; it does not occupy a bottom-navigation slot.
- [ ] FR-D01.07 Present home widgets as unboxed feature sections with a tool title, a button opening its feature page and supplied content. Distinguish adjacent widgets using spacing; do not enclose widgets in cards, borders or shadows. Exact spacing/header-action appearance and per-feature content layouts remain open.

### FR-P01 Proposed recovery/export details — review before implementation

- [ ] FR-P01.01 Provide previewed **Undo merge** scoped to the merge operation group, preserving subsequent changes and showing items that cannot safely reverse automatically.
- [ ] FR-P01.02 Provide a portable export/restore workflow for local-only backup and clean-device recovery, including referenced binaries or a clear missing-file report.
- [ ] FR-P01.03 Define how users acknowledge conflict warnings and how long alternatives, revisions, pre-change backups and deleted items remain recoverable.
- [ ] FR-P01.04 Define sign-out behaviour for locally cached private data and pending unsynced work before exposing destructive clearing controls.

## Non-functional requirements

### NFR-01 Reliability and consistency

- [ ] NFR-01.01 Commit each local domain mutation and its outbound sync record atomically; report saved status only after successful local commit.
- [ ] NFR-01.02 Converge to the same accepted records/conflict alternatives when devices receive the same operations, regardless of delivery order or retries.
- [ ] NFR-01.03 Deduplicate operations/imports/rewards by stable identity; duplicate network delivery must not duplicate user data.
- [ ] NFR-01.04 Preserve acknowledged local saves across process termination/restart within the selected platform's tested persistence guarantees.
- [ ] NFR-01.05 Handle concurrent browser tabs and multiple devices without duplicate device-sequence allocation, skipped edits or broken local transactions.
- [ ] NFR-01.06 Define deterministic last-write ordering and tie-breaking; document that inaccurate offline device clocks can affect the winner, while alternatives remain recoverable.
- [ ] NFR-01.07 Advance discovery cursors only after changes are durably applied; repeated page processing after a crash must be safe.
- [ ] NFR-01.08 Handle partial multi-file publication without assuming Drive offers database-style multi-file transactions.
- [ ] NFR-01.09 Handle timeouts, rate limits, transient failures, full Drive storage and expired/revoked authentication without losing local changes or reporting false sync success.
- [ ] NFR-01.10 Retain sufficient history/tombstones or a validated rebootstrap protocol before compaction; a long-offline device must not erase or resurrect data silently.
- [ ] NFR-01.11 Preserve unsupported future-version payloads and use a defined compatibility/update path rather than overwriting them with an older schema.
- [ ] NFR-01.12 Keep binary upload success, metadata publication and local availability consistent enough that interrupted work remains visible and recoverable.

### NFR-02 Usability and accessibility

- [ ] NFR-02.01 Prioritise mobile timetable checking, deadline checking and quick task capture; prioritise comfortable long-form note writing on desktop.
- [ ] NFR-02.02 Maintain consistent styling, labels, focus/hover/disabled/error states and navigation across custom React Aria-based components.
- [ ] NFR-02.03 Support keyboard navigation, visible focus, meaningful accessible names and screen-reader announcements for core flows.
- [ ] NFR-02.04 Provide readable contrast and app touch areas of at least 48×48 (including icon-only buttons and when visible height is 40px); keep expanded targets non-overlapping. Mobile visual defaults may be larger but are not confirmed, with validation on Android and browser screen readers; exact standards/matrix to be recorded before acceptance.
- [ ] NFR-02.05 Keep sync/conflict indicators nonblocking and make save failures distinguishable from connection loss.
- [ ] NFR-02.06 Preserve editor input/selection during autosave, support IME composition and make visual/source conversion understandable.
- [ ] NFR-02.07 Keep supported screens usable at narrow widths and with on-screen keyboards; do not rely on hover-only controls.

### NFR-03 Performance and resource use

- [ ] NFR-03.01 Read ordinary screens from local storage without waiting for Drive or AI requests.
- [ ] NFR-03.02 Avoid main-thread blocking during large imports, database queries, note processing and sync; measure realistic datasets on Android hardware.
- [ ] NFR-03.03 Load expensive editor/PDF/future semantic modules separately where practical; inspect production bundle composition instead of assuming library size from package names.
- [ ] NFR-03.04 Coalesce sync work, paginate remote listings and apply bounded retries/backoff; do not constantly poll while idle or closed.
- [ ] NFR-03.05 Establish and record startup, editing, query, sync-bootstrap and memory/storage budgets after the first prototype; no unsupported numeric performance guarantee is implied yet.
- [ ] NFR-03.06 Enforce documented file/payload limits and storage/cache budgets, with useful low-space feedback and a recoverable failure path.
- [ ] NFR-03.07 Cache accepted external calendar data and avoid repeatedly fetching whole provider datasets unnecessarily.

### NFR-04 Security and privacy

- [ ] NFR-04.01 Keep developer Gemini secrets out of browser assets, APKs, renderer code, exports and routine logs.
- [ ] NFR-04.02 Use platform-appropriate OAuth/token handling and minimal required Drive permissions.
- [ ] NFR-04.03 Validate imported/synced data, types, references, schemas and sizes; treat cloud and AI output as untrusted inputs.
- [ ] NFR-04.04 Sanitise rendered Markdown/HTML and restrict unsafe URL schemes or embedded content so note content cannot execute arbitrary scripts.
- [ ] NFR-04.05 Keep ordinary diagnostic logs free of tokens, note contents and private application documents.
- [ ] NFR-04.06 Make AI submission visible to the user; local-only mode must not be described as requiring no network while online parsing remains enabled.
- [ ] NFR-04.07 Protect the anonymous parsing endpoint with practical request/payload/rate limits without imposing Google sign-in for the initial release.
- [ ] NFR-04.08 Do not claim end-to-end encryption from ordinary Drive permissions; additional encryption/key recovery is an unresolved future decision.

### NFR-05 Maintainability and extensibility

- [ ] NFR-05.01 Use TypeScript and shared React/domain logic; platform adapters may differ without duplicating feature implementations.
- [ ] NFR-05.02 Use React Aria directly with a custom component layer; do not introduce shadcn/ui as the foundation.
- [ ] NFR-05.03 Separate UI, domain rules, local repositories, sync protocol and external transports so each can be tested independently.
- [ ] NFR-05.04 Keep selected SQLite access behind shared repositories and platform connection adapters; validate browser persistence and native transaction behaviour without coupling feature UI to drivers.
- [ ] NFR-05.05 Keep academic-calendar providers configurable by institution/year/level/variant; do not hardcode NUS rules throughout task/timetable code.
- [ ] NFR-05.06 Version local schemas and sync formats and test future upgrades. Legacy migration from the old Modulo is not required.
- [ ] NFR-05.07 Derive home totals, GPA and search indexes from canonical records rather than syncing independent mutable copies of derived values.
- [ ] NFR-05.08 Preserve stable note/content extraction boundaries for future semantic indexing without implementing embeddings prematurely.
- [ ] NFR-05.09 Use stable ID references in canonical records and centralise relationship resolution in shared queries. Resolved views are derived read models; components must not maintain a second mutable canonical object graph or repeat relationship lookup rules.
- [ ] NFR-05.10 Validate the AppData aggregate and discussed canonical JSON records against the versioned Draft 2020-12 contracts in `docs/schemas`, plus cross-record/domain checks. Class diagrams live in `docs/diagrams`. Editor bodies and sync/recovery payloads require separate contracts before implementation.

### NFR-06 Cost and operating constraints

- [ ] NFR-06.01 Use the selected Google Drive storage approach; no paid managed database dependency is assumed.
- [ ] NFR-06.02 Keep parsing optional and allow quota exhaustion with a manual fallback; no unlimited free AI claim.
- [ ] NFR-06.03 Review licenses, free-versus-paid feature coverage and hosting/runtime limits before adopting a candidate dependency or service.
- [ ] NFR-06.04 Exclude Dexie Cloud or mandatory hosted editor collaboration services unless a later explicit decision changes scope.
- [ ] NFR-06.05 State deployment costs/limits and public-expansion implications before release; initial personal/friends use does not prove free operation at arbitrary scale.

### NFR-07 Verification and compatibility

- [ ] NFR-07.01 Define the supported desktop browser/Android versions and validate core journeys on that matrix before release.
- [ ] NFR-07.02 Validate Android database durability, app updates, process restart, low-space handling and OAuth callbacks before freezing the persistence/wrapper choice.
- [ ] NFR-07.03 Automate domain tests for week/break rules, deadlines/timezones, task state and selected later calculations.
- [ ] NFR-07.04 Automate multi-device conflict, reordered/duplicate operation, offline restart, interrupted merge/reset, stale-device return and account-isolation scenarios.
- [ ] NFR-07.05 Test visual/Markdown round-trip, concurrent note edits, IME input and interrupted attachment upload against representative documents.
- [ ] NFR-07.06 Verify cache/service-worker updates do not pair an incompatible UI with local/protocol schemas or break offline startup.
- [ ] NFR-07.07 Test recovery/export/restore whenever those proposed features become selected release requirements.

## Decision status

- [x] D-01 Select the Android wrapper: Capacitor 8.6.2 selected on 21 November 2026. Electron remains a separate future decision; native durability/compatibility verification continues under NFR-07.
- [x] D-02 Select the local database engine: SQLite across platforms, confirmed 21 November 2026 with worker/OPFS on web and the Capacitor SQLite plugin on Android. Broader persistence/durability acceptance remains open under M03 and NFR-07.02.
- [x] D-03 Select editor/CRDT/Markdown adapters: Tiptap 3, `@tiptap/markdown` and Yjs selected 22 November 2026 after the spike (`docs/plan/editor-spike.md`). Integration acceptance remains open under FR-09/NFR-07.05: source-mode merging, real composition-language input, keyboard scrolling and WebView tests. Samsung Keyboard is deferred pending hardware.
- [ ] D-04 Validate the selected prototype direction of immutable change batches plus checkpoints/documents; finalise publication, discovery, ordering, checkpoint coverage, reset and compaction rules from evidence. Immutable batches/checkpoints were selected 17 November; HLC, field registers, lifecycle recovery and note-history/stream direction were accepted 22 November (`docs/schemas/sync-contracts.md`). Real Drive, reset and compaction validation remain open.
- [ ] D-05 Select parsing framework/hosting, anonymous admission controls and service limits.
- [ ] D-06 Approve visual direction, supported compatibility matrix, performance budgets, file limits and recovery retention.
- [ ] D-07 Approve proposed undo/export/sign-out details and prioritise the later-release backlog.
- [ ] D-08 Define desktop navigation adaptation, home editing controls and device/shared arrangement policy. The fourth bottom-navigation destination is resolved as Notes.

Implementation must trace accepted requirements to validation evidence. Changes to product scope should update both this checklist and `docs/plan/plan.md`; choosing an alternative library must preserve accepted behaviour.
