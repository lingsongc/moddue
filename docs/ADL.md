# Moddue Architecture Decision Log (ADL)

Technical decisions for Moddue and the reasons behind them. Product behaviour is in [PRODUCT.md](PRODUCT.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md). Record contracts are in [schemas](schemas/README.md) and [diagrams](diagrams/README.md).

A selected technology is not necessarily installed yet. This checkout contains the browser UI, the schema contracts and the diagrams. It does not yet include Capacitor, SQLite, Drive, the notes editor, Gemini or a test runner.

## Index

- [ADL-001: Shared web codebase](#adl-001)
- [ADL-002: React Aria for UI primitives](#adl-002)
- [ADL-003: CSS Modules and design tokens](#adl-003)
- [ADL-004: Bundled icons and fonts](#adl-004)
- [ADL-005: Capacitor for Android](#adl-005)
- [ADL-006: SQLite for local storage](#adl-006)
- [ADL-007: Local-first operation](#adl-007)
- [ADL-008: Google Drive for cloud sync](#adl-008)
- [ADL-009: Sync and conflict rules](#adl-009)
- [ADL-010: Tiptap, Markdown and Yjs for notes](#adl-010)
- [ADL-011: Gemini for timetable parsing](#adl-011)
- [ADL-012: Architecture boundaries](#adl-012)
- [ADL-013: Code conventions](#adl-013)
- [ADL-014: v1 data model and invariants](#adl-014)
- [ADL-015: Testing](#adl-015)
- [ADL-016: Security, privacy and cost](#adl-016)
- [Open decisions](#open-decisions)

<a id="adl-001"></a>

## ADL-001: Shared web codebase

**Decision:** Build one TypeScript + React application with Vite. The browser and the Android APK share it, with thin platform adapters where needed. Develop with Node.js 24 LTS and npm.

**Why:** The initial targets are the browser and Android ([PRODUCT.md](PRODUCT.md#platforms-and-audience)). One web codebase serves both, and Vite's static `dist/` output is what the Android wrapper bundles ([ADL-005](#adl-005)).

iOS and Windows are design considerations only. Supporting them needs a separate decision.

<a id="adl-002"></a>

## ADL-002: React Aria for UI primitives

**Decision:** Build custom Moddue components directly on React Aria Components. Do not use shadcn/ui.

**Why:** React Aria provides accessible behaviour (keyboard interaction, focus management, ARIA semantics, dismissal and announcements) without imposing any styling, so every component can have Moddue's own visuals. Using React Aria does not by itself make the app accessible; [DESIGN.md](DESIGN.md#accessibility-and-input) lists the requirements that still need checking.

Date and time values use React Aria types with `@internationalized/date`.

<a id="adl-003"></a>

## ADL-003: CSS Modules and design tokens

**Decision:** Each component has a colocated CSS Module. Colours, typography and other shared values are CSS custom properties in `src/theme.css` and `src/fonts.css`. Global CSS is limited to tokens, font declarations and document defaults.

**Why:** CSS Modules scope class names without a runtime styling library. Custom properties defined on the root also reach overlays that React Aria portals into `document.body`, so popovers and dialogs share the same theme. Components refer to colours by role token, never by hex value.

<a id="adl-004"></a>

## ADL-004: Bundled icons and fonts

**Decision:** Use Keyline icons (`@keyline-icons/react`) through the shared `src/components/Icon.tsx` wrapper, with personalised SVGs in `public/icons` for Home, Calendar, Notes and More apps. Bundle Google Sans and Urbanist through `@fontsource-variable/google-sans` and `@fontsource-variable/urbanist`.

**Why:** The app must work offline, so fonts load from the bundle rather than a CDN. Both font packages include their SIL Open Font Licence. `src/main.tsx` loads the fonts and theme before mounting the app. Icon usage and sizes are in [DESIGN.md](DESIGN.md#icons).

<a id="adl-005"></a>

## ADL-005: Capacitor for Android

**Decision:** Package the Android APK with Capacitor 8.6.2. The native project is generated under `android/` and bundles the Vite output from `dist/`.

**Why:** Capacitor runs the same React/Vite web code inside a native shell. Native plugins (SQLite, Google sign-in) plug in through adapters, without a separate native UI codebase.

<a id="adl-006"></a>

## ADL-006: SQLite for local storage

**Decision:** Use SQLite on both platforms:

- Web: `@sqlite.org/sqlite-wasm` 3.54.1-build1 in a worker, persisted to OPFS.
- Android: `@capacitor-community/sqlite` 8.1.1.

Repositories, transactions and migrations are shared code above a thin driver adapter.

**Why:** SQLite gives real transactions and versioned migrations, and the same engine and schema run on both platforms. Transactions let a record change and its pending sync operation commit atomically ([ADL-009](#adl-009)).

**Consequences:**

- OPFS persistence requires the web app to be served cross-origin isolated (COOP/COEP headers).
- The local database is the normal data source for screens. Do not keep a second mutable global copy of every record without a demonstrated need.
- There is no existing user data, so no importer for earlier formats is needed. Every future schema change ships as a migration that preserves saved data and rejects unsupported newer schemas.

<a id="adl-007"></a>

## ADL-007: Local-first operation

**Decision:** The app works fully without a Google account. Every save goes to local storage first; cloud sync is optional and never blocks editing.

- Keep editing enabled while offline. An ordinary save never waits for a cloud request.
- Queue changes durably and retry while the app is open, foregrounded or reconnected. Sync while the app is closed is not required.
- Report local-save state and sync state separately. A successful upload from this device does not mean every device is up to date.
- Browser and device storage can be cleared or fill up. Do not present local storage or Drive sync as a guaranteed backup.

**Why:** Students need to capture tasks and notes in lectures and on the move, often with poor connectivity. Requiring the network for a save would lose work.

<a id="adl-008"></a>

## ADL-008: Google Drive for cloud sync

**Decision:** Cloud data and files are stored in the user's own Google Drive. Connecting Google is optional and enables sync across devices.

**Why:**

- Drive is free for users, and each user's data stays in their own Google account.
- There is no backend database or file server for the developer to run, pay for or secure.

**Rules:**

- Each Google account has one active cloud dataset. Recovery snapshots are backups, not parallel workspaces.
- Data is split across multiple Drive files, not one all-data JSON file. Splitting files alone does not make concurrent writes safe; validate the sync protocol before expanding features.
- Keep accounts and their pending edits isolated. A failed or unauthorised request never means the cloud is empty.

<a id="adl-009"></a>

## ADL-009: Sync and conflict rules

**Decision:**

- **Atomic outbox:** a record change and its pending sync operation are written in one local transaction. Records have stable identities and operations are idempotent, so replays and retries never duplicate work.
- **Structured fields:** changes to different fields merge. Competing values for the same field use last-write-wins, ordered by immutable edit-order metadata rather than upload or reconnect time. The losing value is preserved and shown through a small nonblocking warning.
- **Note text:** merged automatically through the editor's CRDT ([ADL-010](#adl-010)), with recovery history. Never apply whole-document last-write-wins to a note body, and never use an untested custom text merge.
- **Delete versus offline edit:** the record stays deleted, an edited copy is kept recoverably, and the user is warned. Restoring it is a deliberate action.
- **Connecting existing local data to existing cloud data:** offer exactly three choices: merge and sync, replace local with cloud and sync, or replace cloud with local and sync. Cancel leaves local mode unchanged.
- **Replacement and reset:** keep pre-change recovery data. Another device's stale pending changes must not undo a cloud replacement. Any undo must preserve later edits rather than blindly restoring an old snapshot. The reset/rebootstrap strategy needs explicit validation.

**Why:** Students edit on several devices, often offline. These rules make sure no work is silently lost and that conflicts stay visible without interrupting the user.

<a id="adl-010"></a>

## ADL-010: Tiptap, Markdown and Yjs for notes

**Decision:** Notes use Tiptap 3 with `@tiptap/markdown` for visual editing and Markdown round-tripping, and Yjs for collaborative merging.

**Why:**

- Tiptap gives an approachable visual editor, and its Markdown extension supports optional raw Markdown editing.
- Yjs is a proven CRDT. Offline edits to the same note from several devices merge automatically instead of overwriting each other.

**Constraints:**

- Allow only formatting that survives the visual-to-Markdown round trip.
- Keep note history around conversions. Source mode must not discard edits merged from another device.
- Note bodies are stored separately from note metadata ([ADL-014](#adl-014)).

<a id="adl-011"></a>

## ADL-011: Gemini for timetable parsing

**Decision:** Use Gemini to parse timetable images. No developer API key is distributed in the app.

**Why:** Gemini's free tier covers the initial small scale (personal use and friends) at no cost.

**Constraints:**

- Parsing works without Google sign-in, but requires internet access.
- Show actionable quota and error states. Manual entry always remains available.
- Treat model output as untrusted. Validate it, and let the user review and correct it before saving.

<a id="adl-012"></a>

## ADL-012: Architecture boundaries

- Separate feature UI, domain rules, local repositories, the sync protocol, provider integrations and platform adapters.
- UI components never call Drive directly or own reconciliation rules.
- Keep storage and network boundaries explicit, so persistence and sync can be tested without rendering React or calling real services.
- Keep externally derived data and indexes distinct from canonical user records. A failed refresh must not erase user changes.
- Shared product-neutral UI lives in `src/components`. Feature-owned components live in `src/features/<feature>/components` with colocated styles. Reuse across screens does not by itself move a component into shared UI.
- Keep files focused, but do not create a module for every trivial helper.
- Add only dependencies with a concrete role, reviewed for licence, cost and maintenance.

<a id="adl-013"></a>

## ADL-013: Code conventions

- In a module with one primary export, put imports, types and static configuration above it. Private helpers may follow it.
- Keep state- or ref-dependent callbacks near their use.
- Use explicit domain types at persistence, sync, import and integration boundaries. Validate untrusted runtime input instead of trusting a type annotation.
- Comment only where intent, ownership, conflict handling, failure recovery, platform behaviour or a non-obvious choice needs explaining. Do not narrate ordinary code.
- Preserve existing names and formatting. Avoid broad renames or reformatting without a reason.

<a id="adl-014"></a>

## ADL-014: v1 data model and invariants

The [JSON schemas](schemas/README.md) define the v1 record contracts; the [diagrams](diagrams/README.md) show the relationships.

### Representation

- AppData has `schemaVersion: 1` and an `id`. Every child record carries `appDataId`, which refers to the enclosing AppData: the complete local/account dataset across all handbooks, not a handbook or Google account ID.
- Optional values are explicit `null`, and empty lists are `[]`. Every AppData collection is required, including the single general notebook.
- AppData holds flat typed collections. Module tasks and general-inbox tasks share `tasks`; module notebooks and the general notebook share `notebooks`. Relationships use IDs, never nested duplicates, and resolved query results are not stored.
- AppData is a collection model. It is not a load/upload unit, not a Drive file layout, not a database index plan and not a complete backup. It excludes separately stored note bodies and file bytes, as well as sync and recovery history.
- Schemas reject unknown properties and unknown versions. Keep unsupported incoming payloads separately and ask for a compatible app version; never strip fields and overwrite newer data.
- Schema validation does not fill defaults, check references or persist anything. Those checks belong at explicit domain/storage boundaries.
- Register schemas locally by `$id`; the `modulo.example` identifiers are not download endpoints. Enable `date`/`date-time` format checking in the validator.

### Cross-record rules

- Every child record has `appDataId === AppData.id`. Reject duplicate record IDs, even on non-identical objects. IDs are opaque, generated offline and globally unique; module codes and names are editable labels.
- A handbook is one semester. Each module belongs to one handbook; retaking a course creates a new module record. Switching handbooks changes the view and keeps older notes.
- Each handbook has one timetable. Each slot belongs to one timetable, and its module belongs to that timetable's handbook. Slot membership changes go through the sync protocol, not whole-list last-write-wins.
- `Task.moduleId: null` means intentionally unassigned (general inbox). A non-null ID that is temporarily unresolved during partial sync is a different state and must not be cleared.
- Each module has one notebook. Each dataset has one general notebook (`moduleId: null`), which is outside handbook filtering. Folders and their notes belong to the same notebook; reject folder cycles. `Note.folderId: null` places a note at the notebook root. Each note owns one note document.
- Each attachment has at least one local version, which may still be waiting to upload. Versions are immutable. Verify byte size and SHA-256 against the actual bytes. Re-importing an annotated PDF creates a new version.
- Content links connect modules, tasks, notes and attachments through typed `{ type, id }` references. Their endpoints must exist (or stay visibly unresolved during partial sync). Reject self-links and duplicate directed pairs. Links confer no ownership and no cascading deletion.

### Tasks and deadlines

- Task status is `pending`, `ongoing` or `done`. The v1 task schema still has `completed: boolean` and must be updated before tasks are persisted. No migration is needed because no user data exists.
- The task type master list has the identifiers `assignment`, `quiz`, `exam`, `tutorial`, `homework`, `admin` and `event`. Each education level offers a subset ([PRODUCT.md](PRODUCT.md#tasks)). The list can grow.
- A deadline is one atomic value. An omitted input time resolves to `23:59` before storage, and stored times have minute precision. The deadline stores the originating IANA timezone, the entered local date/time and the UTC instant, which must agree. Resolve ambiguous or nonexistent local times explicitly. Display uses the viewer's current timezone; changing it does not edit the deadline.

### Timetable

- Slots store local times for any of the seven weekdays. There are no weekday, time-of-day or institution-specific restrictions.
- A class that crosses midnight is stored as two slots: one ending at the end of its start day, and one starting at 00:00 on the next day.
- Week patterns are all, odd, even or an explicit list of positive teaching-week numbers. `weekPattern: null` means unknown and needs review; it never silently means all weeks. Validate week numbers against the academic calendar.
- A date exception cancels a class or overrides its time and/or location on one date, including scheduling it during a break. Allow at most one exception per slot and date. A location-only override keeps the normal times.
- Missing source details (venue, class type, group) stay `null`; never fabricate them.
- Validate real dates, timezones and ordered ranges. Do not impose one institution's calendar rules globally.

### Content references

- `contentRef` on note documents and attachment versions identifies separately stored content. It is never inline base64, a device path or a provider-specific ID. Local and remote location mappings are separate infrastructure data.
- Sync operations, field edit ordering, conflicts, tombstones, reset generations, checkpoints, parsing drafts, academic-calendar records and device caches are not in the v1 schemas. Define them before implementing those behaviours.
- An export/restore package needs referenced content and its own versioned manifest in addition to AppData.

### Queries

Shared queries assemble ID-linked records for screens, for example a task with its resolved module. Query results are never stored or synced. The selected handbook is a device preference.

### Diagram legend

Association diagrams show domain relationships, not object pointers. The record/query diagram shows storage IDs. Fields are partial. `0..1` is optional and `0..*` is any number. Composition means ownership, not immediate physical deletion of recovery data.

<a id="adl-015"></a>

## ADL-015: Testing

**Decision:** Domain and storage tests use Node's built-in test runner with `tsx`. Shared transaction and repository tests use real Node SQLite; native and worker driver tests mock only their platform boundary.

**Why:** Node's runner needs no extra framework. Running repositories against real SQLite catches transaction and migration bugs that mocks would hide.

Keep pure domain/sync tests separate from rendering, browser and native checks. This checkout has no test script yet.

<a id="adl-016"></a>

## ADL-016: Security, privacy and cost

- Keep developer API keys and OAuth secrets out of distributed code, exports and logs. Use the platform's credential storage and the minimum necessary permissions.
- Treat AI output, Markdown, imported documents and synced payloads as untrusted. Validate structures and render content safely.
- Do not log note text, attachments or tokens in routine diagnostics.
- A free library does not imply free hosting or public-scale operation. Check licences and paid-feature limits before adopting a dependency.
- Define retention, restore and sign-out/clearing behaviour before implementing destructive recovery operations. App-visible recovery periods and sync-history retention are separate concerns.

## Open decisions

- **Web hosting:** which provider. It must serve COOP/COEP headers for SQLite OPFS.
- **Gemini access:** how requests are made without shipping a key (proxy or serverless function, and where it runs).
- **Production Google credentials:** OAuth flow and token storage on web and Android.
- **Drive sync protocol:** file layout, reset/rebootstrap and validation approach.
- **Note storage:** Yjs persistence and transport over Drive, how raw Markdown source mode merges with Yjs, and note recovery history.
- **Retention:** recovery periods, restore, and sign-out/clearing behaviour.
- **Export and restore:** package format, and attachment offline-content contracts.
- **Query API:** refresh/subscription interface between repositories and screens.
- **End-of-day encoding:** how the first slot of a split overnight class encodes its end time. `localTime` currently stops at 23:59.
