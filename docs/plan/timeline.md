# Moddue delivery timeline

Updated: 25 November 2026 (Asia/Singapore). Tracked delivery roadmap. No dates/effort estimates are implied by the milestone order. Follow AGENTS.md, decisions in docs/plan/plan.md and acceptance in docs/plan/requirements.md. This roadmap is not blanket implementation approval.

## Current state and next action

M02 component batch is accepted; previews are retired. M03 remains in progress: SQLite feasibility evidence is recorded in docs/plan/sqlite.md, Tiptap/Markdown/Yjs is selected after the retired spike (docs/plan/editor-spike.md), and the sync contract direction is accepted (docs/schemas/sync-contracts.md). The current app remains the isolated SQLite title-and-Save prototype.

**Next smallest action: isolated browser/Android sign-in and Drive spike.** Review the Android auth adapter and agree pass/fail checks first. Validate browser auth with SQLite isolation headers, account identity/isolation, app-data publication/discovery and failure recovery. M04/product feature work has not started. Wider M01 layouts and outstanding platform/editor acceptance continue; do not restart the retired component catalogue or editor comparison.

## Sequence at a glance

| Segment | Milestones | Feature/outcome to complete | Gate |
|---|---|---|---|
| A. Style and component library | M01–M02 | Approved visual direction, tokens and first reusable components | Style agreed; components demonstrated and accessible |
| B. Reliable foundation | M03–M04 | Validated platform/storage/editor choices and local-first Drive sync | Failure cases pass before feature expansion |
| C. Academic daily workflow | M05–M08 | Navigation, semesters/modules, tasks, deadlines, timetable and reviewed image parsing | Useful offline academic app on browser and Android |
| D. Notes and files | M09–M10 | Versioned attachments, offline pinning, visual/Markdown notes and concurrent text merging | Notes and pinned files survive offline/restart/sync journeys |
| E. Core release | M11–M12 | Integrated home/context, recovery controls and validated distribution | Core acceptance and platform evidence recorded |
| F. Expansion | L01–L08 | Separately prioritised enhancements | Scope/order decided before each enhancement |

Dependency chain: `M01 → M02 → M03 → M04 → M05 → M06 → M07 → M08 → M09 → M10 → M11 → M12`.

This is the default working order, not a demand to defer all integration until the end. Extend and revalidate sync with every new record type; add required components as features need them. Platform and editor feasibility checks happen in M03; native and editor acceptance continue through the relevant milestones. An optional expansion must not delay M12 without an explicit release-scope decision.

## Segment A — Style and component library first

### M01 — Finalise the visual direction

Status: `in_progress` · Depends on: none

**Do:**

- [ ] Settle representative product screen references, density and layout; shared palette/typefaces/component geometry already live in docs/DESIGN.md. React was used for the accepted component review; Figma is not required.
- [ ] Compare a small number of concrete style directions using a mobile home with the default timetable widget, quick task capture and a desktop notes layout. These are design examples, not functioning features.
- [ ] Adapt the confirmed phone navigation to desktop and settle detailed return behaviour. Add task uses a dedicated page; phone calendar overlay remains open.
- [ ] Complete wider spacing/type scales, semantic status/module colours and representative layouts around the existing theme/component rules.
- [ ] Record the selected direction, references, token roles, representative layouts and unresolved details in a discoverable design reference. Record its actual path/link here once created.

**Complete when:** the user has approved one visual direction and representative phone/desktop layouts, and another agent can identify its tokens and interaction rules without guessing. No product feature needs to work yet.

**Trace:** PLAN §§5, 6.9, 15; REQUIREMENT D-06, D-08; NFR-02.01–04, NFR-05.02.

### M02 — Build the first component-library slice

Shared product-neutral components are implemented; feature-owned HomeWidget and TaskCard belong to M11 and M06. Visual values and provisional choices are in docs/DESIGN.md.

Status: `complete` (user-accepted component batch; native/screen-reader checks remain outstanding) · Depends on: M01; the user authorised button and field component slices before broader M01 completion

Implemented: buttons, fields/pickers, Checkbox, Switch, RadioGroup, Dialog/ConfirmationDialog, ActionMenu, Tabs, StatusBadge, InlineNotice, Spinner and ProgressBar, with CSS Modules and semantic theme tokens. Historical desktop/narrow/keyboard checks passed; real Android, screen readers and text scaling remain acceptance work. Add components as features require them. The showcase was removed at the user's request.

**Trace:** NFR-02.02–04, NFR-02.07, NFR-05.01–03.

## Segment B — Prove the foundation before expanding features

### M03 — Validate platform, persistence and editor choices

Status: `in_progress` (storage/editor choices recorded; auth/Drive feasibility and remaining acceptance open) · Depends on: M02

**Do:**

- [ ] Select a supported browser/Android test matrix and review candidate dependencies for licence, free-feature coverage, cost and maintenance.
- [ ] Validate an Android wrapper with an early APK containing the same React UI: touch/keyboard input, offline startup, process restart, file handoff and OAuth callback feasibility. Capacitor 8.6.2 is selected; remaining lifecycle/integration checks still apply.
- [ ] Validate the selected SQLite direction against atomic record/outbox transactions, reactive reads, cross-tab writes, migrations, restart and real Android durability. Retain the selected adapters and shared repository/platform boundaries; engine selection alone does not complete acceptance. Progress 21 November 2026: adapters selected and documented; atomic saves, post-commit refresh, two-tab writes, migrations, browser restart and emulator force-stop/reboot/reload pass (`docs/plan/sqlite.md`). Left unticked until physical-device durability is checked.
- [ ] Finish editor feasibility acceptance for selected Tiptap/Markdown/Yjs: real composition-language input, keyboard scrolling and source-mode merging. The Tiptap/Milkdown comparison is complete and retired; do not rerun it. See `docs/plan/editor-spike.md`.
- [ ] Define remaining body, operation, conflict, tombstone, calendar, parsing-draft and recovery contracts where needed. Reuse `docs/schemas` and `docs/diagrams`; do not interpret AppData as a single Drive save file.
- [ ] Agree storage/file limits, retention, sign-out behaviour and performance budgets as they become necessary. Keep unresolved decisions explicit.

**Complete when:** the chosen wrapper/storage/editor directions have recorded feasibility evidence and limitations, with enough contracts to implement M04. Failed candidates result in a revised decision, not a claimed pass.

**Trace:** D-01–03, D-06; NFR-05.03–10; NFR-06.03–04; NFR-07.01–02, NFR-07.05.

### M04 — Complete local-first saves and validated Drive sync

Status: `not_started` · Depends on: M03

**Do:**

- [ ] Build a minimal record repository with runtime/domain validation, stable IDs, atomic mutation plus durable outbox, schema upgrades and screens reading local queries.
- [ ] Validate the selected prototype direction: immutable change batches plus checkpoints/documents. Start with simulated transport, then prove publication/discovery against real Drive on supported platforms. Revisit alternatives only if evidence warrants it.
- [ ] Implement idempotent processing, deterministic immutable edit ordering, independent-field merging, retained structured alternatives and nonblocking warnings. Treat a deadline as one logical value.
- [ ] Implement delete/edit recovery without resurrection and validate the selected note-update transport/merge path with the M03 editor spike.
- [ ] Support local-only mode, optional Google connection, one active dataset/account, isolated credentials/outboxes and the three connect-time actions: merge and sync; replace local with cloud and sync; replace cloud with local and sync. Cancellation preserves local mode/data.
- [ ] Preserve pre-change recovery data; validate reset generations/rebootstrap so stale pending work cannot undo a replacement. Agree retention before destructive cleanup.
- [ ] Cover restart, concurrent tabs, three-device delivery permutations, duplicates, clock skew, pagination/cursor crashes, partial publication, revoked access, full storage, unknown versions and long-offline-device return.
- [ ] Measure bootstrap/history growth; validate checkpoint coverage and either safe compaction or an explicit bounded retention/rebootstrap policy before relying on it.
- [ ] Wire truthful local-save versus sync status and open/foreground/reconnect/manual retry behaviour; never require cloud success for local edits.

**Complete when:** an offline edit survives restart, independent device changes converge, conflicting work remains recoverable, and replacement/account/failure scenarios have reproducible evidence. Do not expand product features while this gate is unproven.

**Trace:** FR-01.03–07; FR-02–04; NFR-01; NFR-04.02–03, NFR-04.05; NFR-07.04; PLAN §8.

## Segment C — Complete the academic daily workflow

### M05 — App shell, semesters and module context

Status: `not_started` · Depends on: M04

- [ ] Implement responsive navigation using M02 components, local-only onboarding and account/settings access. More apps lists every implemented feature; Add task launches capture with an appropriate return path.
- [ ] Implement Handbook/semester and module creation, editing and switching with stable identities and the agreed schema relationships.
- [ ] Provide module-home structure, general inbox and general notebook context. Preserve older-semester data and avoid title-based identity matching.
- [ ] Start the home with the default timetable-widget setup state; connect feature content as it becomes available.
- [ ] Verify local reads, offline reopen and sync of the implemented records on browser and Android. Add an early shell caching/update strategy compatible with schema versions.

**Complete when:** a user can enter locally without Google, create/switch semesters/modules, navigate by keyboard/touch and reopen their saved context offline. Empty future sections are clearly setup/empty states, not fake features.

**Trace:** FR-01.08–11; FR-05; FR-02.09; FR-D01.06; NFR-07.06.

### M06 — Tasks and the deadline calendar

Mobile refinement: full board uses tap-only status tabs; task-card swipes change status (right forward, left back, skip disabled In progress, stop at ends). Fast swipes or sufficient travel commit immediately; short slow swipes snap back unchanged. Specify/test thresholds, vertical-scroll/tap discrimination and one-action commitment during M06. Home adaptation remains open. Mobile calendar overlay is undecided between bottom drawer and large centred dialog. Component geometry is in docs/DESIGN.md.

Confirmed direction: task Kanban board with Not started, In progress (enabled by default, can be disabled for the whole board) and Completed. Disabling shows confirmation before automatically moving all In progress tasks to Not started; cancellation preserves both tasks/setting. Task activation opens details with edit options. Sort by deadline/module; no manual ordering. Calendar day detail uses a large dialog with previous/next day, deadlines, task details with Back, and Add task navigation to a dedicated page with the date prefilled. Mobile board layout is confirmed as tap-only status tabs; mobile dialog presentation remains open. Before implementation, settle setting persistence/sync scope and evolve the boolean-only completion contract. Include non-drag status changes; keep columns unboxed with no nested cards.

Status: `not_started` · Depends on: M05

- [ ] Complete general/module quick capture, edit, completion/reopen, deletion, filters, sorting and overdue/upcoming views.
- [ ] Support undated tasks and optional deadline time; resolve omitted time to `23:59` once in the entry timezone, with minute precision.
- [ ] Persist origin timezone/local input plus actual instant atomically; test midnight/date changes and ambiguous/nonexistent times. Changing viewer timezone must not generate edits.
- [ ] Build the deadline-only calendar, open its associated tasks and keep task/calendar/home summaries derived from the same records.
- [ ] Validate offline capture/restart, independent completion/deadline edits and competing deadline values with the M04 conflict UI.

**Complete when:** capture → review on calendar → edit → complete works locally and across devices, including administrative work and retained deadline conflicts.

**Trace:** FR-08; FR-03.05; NFR-07.03.

### M07 — Manual timetable and academic-calendar rules

Status: `not_started` · Depends on: M06

- [ ] Complete manual timetable/session editing and week/day navigation with all seven weekdays and odd/even/explicit weeks. Per-class date cancellations and overrides are out of scope.
- [ ] Preserve class details and distinguish unknown patterns from all-week classes; settle overnight-session semantics before claiming support.
- [ ] Share institution-aware teaching-week/break calculations between timetable and home. Keep timetable sessions separate from deadline-calendar entries.
- [ ] Validate a feasible official-NUS break-data workflow, with provenance, institution/year/term/programme identity, review, offline cache and manual fallback. Do not assume an official machine-readable API.
- [ ] Preserve manual corrections and academic-calendar single-day exceptions during refresh; failed refresh retains accepted data.
- [ ] Populate the default home timetable widget and expose the full timetable through More apps.

**Complete when:** representative semester schedules, weekend/odd-even classes and breaks agree across timetable and widget, survive offline restart and sync correctly.

**Trace:** FR-06.03–05, FR-06.07–11; FR-07; FR-D01.06; NFR-05.05, NFR-07.03.

### M08 — Reviewed image timetable parsing

Status: `not_started` · Depends on: M07

- [ ] Select and create the fresh protected Gemini parsing integration and hosting; verify current provider limits/access when implementing. Keep developer secrets server-side.
- [ ] Permit the agreed small-scale parsing without Google sign-in, with payload/rate limits and clear online-submission consent/progress.
- [ ] Show source and draft results for correction before acceptance. Preserve weekend classes, visible class details and week patterns; flag ambiguity instead of fabricating data.
- [ ] Complete append/merge versus replacement, idempotent confirmation/retries and recoverable import grouping.
- [ ] Handle unavailable internet, quota, invalid output and failed requests; retain manual entry and define visible retry behaviour for offline-selected sources.

**Complete when:** a representative timetable image can be reviewed, corrected and imported once without dropped supported details; failed/quota-limited parsing leaves existing data usable and unchanged.

**Trace:** FR-06.01–06, FR-06.09–10; FR-11; NFR-04.01, NFR-04.03, NFR-04.06–07.

## Segment D — Complete files and authored notes

### M09 — Attachments, offline pinning and PDF versions

Status: `not_started` · Depends on: M08

- [ ] Implement PDF/image import, listing, open, rename, deletion and links to modules/tasks without duplicating binaries for every link.
- [ ] Store bytes separately from records, validate hash/size and maintain immutable attachment versions. Distinguish local availability from upload/metadata publication status.
- [ ] Complete on-demand download, file/module pinning, cache controls, low-space handling, offline upload and resumable/retry-safe transfers where required by agreed file limits.
- [ ] Support external PDF annotation followed by explicit re-import as a new version, retaining the original. Verify browser and Android handoff/cancellation paths.
- [ ] Test interrupted transfers, missing bytes, conflicting versions, recovery references and cache release versus deletion.

**Complete when:** pinned files open offline, interrupted transfers recover, explicit PDF re-import preserves versions and linked records never imply unavailable bytes are locally ready.

**Trace:** FR-10; FR-03.10; NFR-01.12; NFR-03.06; NFR-07.05.

### M10 — Visual/Markdown notes and safe concurrent writing

Status: `not_started` · Depends on: M09; uses the M03 editor decision and M04 merge foundation

- [ ] Integrate the selected editor, module folders and general notebook, with stable note/document IDs and local autosave.
- [ ] Complete supported formatting and accessible insertion controls: tables, code, equations, managed images and checklists. Keep advanced table formatting out of the initial subset.
- [ ] Implement optional Markdown source mode against the same logical document; retain conversion history and protect concurrent incoming edits during source editing.
- [ ] Complete proven CRDT note merging, revision recovery and local keyword/title search over an explicitly recorded scope. Keep future semantic extraction behind a clean boundary.
- [ ] Link notes/files/tasks/module context without moving older notes on semester switch; sanitise content and validate URLs/imported payloads.
- [ ] Verify representative round-trips (including the `$` escaping tests in `docs/plan/editor-spike.md`), concurrent typing/block changes, offline restart, pasted images, IME/selection, phone keyboard and long desktop writing sessions.

**Complete when:** desktop and phone can edit a note offline, reconnect and preserve merged text/history; supported visual/source conversions retain content and all referenced image bytes remain recoverable under the selected policy.

**Trace:** FR-09; FR-05.04–05, FR-05.09; FR-03.06; NFR-02.06; NFR-04.04; NFR-05.08; NFR-07.05.

## Segment E — Integrate and validate the core release

### M11 — Home, connected journeys and recovery controls

Home-owned component follow-up: implement HomeWidget under `src/features/home/components` as an unboxed tool title/navigation-action/content section, separated from other widgets with spacing. Preserve the design/acceptance notes in `docs/plan/plan.md` §6.6. It is excluded from the shared component plan; final header action/spacing and per-feature content layouts remain open.

Status: `not_started` · Depends on: M10

- [ ] Complete default timetable, upcoming/overdue work and agreed note summaries from canonical queries; quick links open the same implemented destinations as More apps.
- [ ] Decide home-customisation delivery priority explicitly. If selected for core, define controls/layout-sync policy and implement persistent section/item reordering, full widgets and quick links, including a non-drag keyboard/touch option. Otherwise record its agreed destination in the expansion backlog; do not silently defer it.
- [ ] Finish contextual journeys: module → task → calendar, module → note/file, home → timetable, conflict warning → alternative → deliberate restore.
- [ ] Complete understandable account/storage/recovery settings. Confirm retention, sign-out/clearing and any export/restore or undo scope before implementing destructive controls. Proposed undo/export remain unselected until decided.
- [ ] Check loading, empty, denied/revoked, low-space, offline, pending-sync and recovery states across real feature data.

**Complete when:** core features form coherent journeys, home scope is explicitly settled, and recovery/status controls match actual guarantees without blocking ordinary editing.

**Trace:** FR-D01; FR-01.10; FR-03–04; NFR-02.05; FR-P01 only as explicitly selected.

### M12 — Browser and Android core release acceptance

Status: `not_started` · Depends on: M11

- [ ] Run the applicable requirement checklist and record evidence; repair gaps before marking acceptance. Run available type checks, relevant tests and production build; add/select missing test tooling only when approved/needed.
- [ ] Validate installation, APK lifecycle, browser/PWA offline reopen, updates/schema upgrades, OAuth redirects, low storage and long-offline/stale-device return on the agreed matrix.
- [ ] Validate narrow layouts, text scaling, Android keyboard/lifecycle, browser/native screen readers, focus and touch. Desktop resizing alone does not satisfy Android acceptance.
- [ ] Measure realistic startup, editor, query, bootstrap, storage and transfer behaviour against agreed budgets; document supported limits and free-service fallback.
- [ ] Verify clean-device recovery/export/restore if selected; disclose missing bytes and actual backup limitations. Resolve whether additional portable backup is a release gate rather than assuming it.
- [ ] Record release blockers and residual limitations. Prepare distribution instructions; commit, push, deploy or publish only on explicit request.

**Complete when:** the selected core acceptance criteria pass on browser and Android with evidence, no known silent-loss path remains unresolved, and the user can review the release and its limits.

**Trace:** all selected core FRs; NFR-01–07; PLAN §14. Later features are not core-release gates unless explicitly promoted.

## Segment F — Expansion backlog; choose scope and order separately

These IDs preserve requested work without pretending that later-scope designs, technologies or their relative order are approved. Add dependencies and split each into reviewable increments before starting it.

| ID | Feature | What to complete / acceptance direction | Dependency or decision |
|---|---|---|---|
| L01 | Home customisation, if not delivered in M11 | Persistent reorderable full widgets and quick links, same feature destinations, keyboard/touch alternatives | Phase must be explicitly settled in M11; resizing and shared/device layout remain separate decisions; FR-D01 |
| L02 | Recurring assignments, then reminders | Stable occurrences, independent completion, skips/exceptions and one-versus-future edits; no duplicates across offline devices. Treat reminder permissions/background promises separately | After core; choose patterns and platform delivery; FR-L01.01–03 |
| L03 | Internship tracking | Agreed stages/views, next actions/interviews, deadlines and linked notes/file versions; data independent of active semester unless deliberately linked | Lower priority after core; choose detailed workflow; FR-L01.05 |
| L04 | Syllabus assessment parsing | Reviewed source-backed components/percentages, ambiguity/total checks and manual correction; reuse protected parsing service | Priority/input formats/assessment model open; do not couple timetable parsing to this work; FR-L01.08 |
| L05 | GPA and study progress | Explicit grading schemes/S/U semantics; selected timer/history features with lifecycle-safe state. City only if selected, with sync-safe deterministic rewards | Lower priority; settle timer overlap, schemes and city scope; FR-L01.06–07 |
| L06 | In-app PDF annotation | Selected highlight/comment/drawing tools, compatible version storage and recoverable edits | Future; external annotation/re-import remains core workflow; FR-L01.09 |
| L07 | Semantic note search | Useful passage retrieval across authored notes with stable links; retain keyword search and rebuildable derived indexes | Future; choose privacy/model/cost/language/offline scope; PDFs/OCR and generated answers are not implied; FR-L01.11–12 |
| L08 | Institution expansion and shuttle information | Add institution-specific academic providers; independently validate shuttle API access and selected stops/routes/arrivals with stale-data labels | Future; NUS is first shuttle candidate, live API availability unproven; do not sync public arrival streams through personal Drive; FR-L01.10, FR-L01.13–15 |

## Continuing work

Inspect actual files and Git status before each increment. Preserve unrelated changes, keep implementation small and verify the affected behaviour. Record evidence in the appropriate testing document; keep only current status and the next action here. Keep the tracked planning files current; do not claim a prototype satisfies product acceptance.

M03 still needs the auth/Drive spike and remaining storage/editor acceptance listed in the evidence documents. Before M04, define validated operation/body/reset envelopes and failure simulations. Keep all alternatives, tombstones, recovery copies and revisions during M04 testing; choose retention before cleanup.

### Google Cloud setup for the next spike

Received 22 November 2026; public client identifiers, not secrets. Configured scopes: `drive.appdata`, `openid`, `email`. User prefers the Android Studio emulator for device checks. Configuration has not yet been validated by an app sign-in.

- Project number: `947249308413`.
- Web client: `947249308413-fhqdu7tkp0lba5ok1g23adgnilci2pdm.apps.googleusercontent.com`.
- Android debug client: `947249308413-lgpkquvqv8d1mk9phoq655avr54la2na.apps.googleusercontent.com`.
- Android package: `com.moddue.app`; debug SHA-1: `A1:04:1D:73:9A:11:B6:CC:FF:CC:B7:F8:1C:46:8A:44:6A:A1:4E:2F`.
