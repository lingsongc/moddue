# Moddue Architecture Decision Log (ADL)

Technical decisions for Moddue and the reasons behind them. Product behaviour is in [PRODUCT.md](PRODUCT.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md). Record contracts are in [schemas](schemas/README.md) and [diagrams](diagrams/README.md).

A selected technology is not necessarily installed yet. Installed today: the React UI shell and shared components, Capacitor for Android, SQLite storage with its tests, and the Google sign-in plugin. Not installed: Drive sync, the notes editor (Tiptap/Yjs) and the parsing service. The [architecture diagram](diagrams/architecture.md) shows how the layers fit together.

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

**Web addresses:** the app is served from `/app/` and uses hash routes (`/app/#/home`), so the web host needs no per-page rewrites and Android uses the same routes. Vite's dev and preview servers use `/app/`. Builds use relative asset URLs, so one `dist/` works both at `/app/` and at Capacitor's root. The web host must redirect `/app` to `/app/`. The rest of `moddue.com` is for public pages such as the landing and login pages.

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

**Details:**

- The APK contains the web assets, so it starts offline and needs no dev server. Builds need Java 21 and Android SDK platform 36.
- Native Google sign-in uses `@capgo/capacitor-social-login` 8.7.13, configured for Google only. `capacitor.config.ts` sets `loggingBehavior: 'none'` so OAuth responses are never copied into WebView logs.
- Android Auto Backup is disabled. Reinstalling the app or moving to a new phone never restores an old database whose pending changes could conflict with the cloud.

<a id="adl-006"></a>

## ADL-006: SQLite for local storage

**Decision:** Use SQLite on both platforms:

- Web: `@sqlite.org/sqlite-wasm` 3.54.1-build1 in a worker, persisted to OPFS.
- Android: `@capacitor-community/sqlite` 8.1.1.

Repositories, transactions and migrations are shared code above a thin driver adapter.

**Why:** SQLite gives real transactions and versioned migrations, and the same engine and schema run on both platforms. Transactions let a record change and its pending sync operation commit atomically ([ADL-009](#adl-009)).

**Consequences:**

- OPFS persistence requires the web app to be served cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`). The Vite dev and preview servers send these headers, and the web host must too.
- If storage can't start, the app shows an error. It never falls back to in-memory storage, which would silently lose work.
- The local database is the normal data source for screens. Do not keep a second mutable global copy of every record without a demonstrated need.
- **Before the first public release**, the schema stays at version 1 and is edited in place, because there is no user data to preserve. After changing it, delete local development databases (clear site data or reinstall the app); an old database at the same version would not be upgraded. The local database is named `moddue`.
- **From the first release on**, every schema change is a new numbered migration that preserves saved data and rolls back on failure. A database newer than the app supports is refused rather than overwritten.

**Implementation:**

- A thin wrapper (`src/data/sqlite`) runs parameterised queries and scoped transactions, and serialises connection use across awaits. No ORM.
- `databaseConnection.ts` opens the database on first use and runs a repository's operations one at a time. It closes a connection that stops working, retries a failed close before anything else runs, and then reopens. Repositories own their SQL and validation, not the connection.
- On web, a write transaction starts with `BEGIN IMMEDIATE` and retries while another tab holds the write lock. On Android, opening a connection reconciles the plugin's connection registry and rolls back any leftover transaction before running migrations.
- Each local database has one `app_data` row holding the dataset ID that every record's `appDataId` uses. It is generated once, inside the migration that creates it.
- The task repository validates every record (including deadline consistency) before writing, and rejects an existing ID whose stored content differs. An identical retry returns the stored record without writing again.
- Task creation writes the task and a `pending_operations` row atomically. This initial payload is keyed by task ID and is not the protocol operation log/outbox: device sequence, HLC, field/lifecycle versions, generation and account partitioning are not implemented. The repository currently exposes save, count, subscribe and close, with no task list/edit/delete API.
- After a commit, repositories notify subscribers, and a BroadcastChannel tells other tabs to refresh. Messages carry only database and topic names, never record contents.
- A failed save never notifies, and listener errors never undo a committed write.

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

- Data lives in the hidden app-data folder (`drive.appdata` scope), so the app never reads the user's other Drive files. Sign-in also requests `openid` and `email`.
- Each Google account has one active cloud dataset. Recovery snapshots are backups, not parallel workspaces.
- Data is split across multiple Drive files, not one all-data JSON file ([sync contracts](schemas/sync-contracts.md#9-drive-publication-outline)). Splitting files alone does not make concurrent writes safe; validate the sync protocol before expanding features.
- Keep accounts, their credentials and their pending edits isolated. A failed or unauthorised request never means the cloud is empty.
- Remember the connected account across restarts. The app opens the local workspace without waiting for Google and does not ask for sign-in on every launch. Expired access pauses sync, not local use: pending work is kept and access is renewed when online, and the user is asked to reconnect only when they must act.
- Never blindly retry a create after a timeout, because the write may have committed. Operations are deduplicated by ID instead.

**Feasibility:** a spike (kept locally in `spikes/drive/`) proved the basic transport: Google sign-in, app-data upload/download, listing and Changes discovery with pagination. On Android it also covered revoked access and isolation between two accounts. It does not prove the sync protocol itself.

<a id="adl-009"></a>

## ADL-009: Sync and conflict rules

**Decision:**

- **Atomic outbox:** a record change and its pending sync operation are written in one local transaction. Records have stable identities and operations are idempotent, so replays and retries never duplicate work.
- **Sequence and clock scope:** sequence and hybrid logical clock (HLC) state belong to `(deviceId, appDataId, generation)`. Sequence starts at 1 per stream; HLC combines wall time with a logical counter. Both resume after restart and commit with the operation/history they describe. Received eligible operations advance HLC, not local sequence. Retried operations keep their identities and original metadata. A new generation has fresh stream state; missing/corrupt existing state requires trustworthy recovery or stops authoring rather than silently resetting. Exact transitions, receive eligibility and overflow rules are in [sync contracts §3](schemas/sync-contracts.md#3-edit-order-hybrid-logical-clock). Simulation validation precedes persistence integration.
- **Structured fields:** changes to different fields merge. Competing values for the same field use last-write-wins, ordered by immutable edit-order metadata rather than upload or reconnect time. The losing value is preserved and shown through a small nonblocking warning.
- **Resolving a known field conflict:** editing that field from a view that knows of the conflict supersedes all its known competing values and clears the conflict. Resolved values need not remain active alternatives; keep enough causal metadata for safe replay. A value not yet known to that view can still cause a later conflict.
- **Note text:** merged automatically through the editor's CRDT ([ADL-010](#adl-010)), with recovery history. Never apply whole-document last-write-wins to a note body, and never use an untested custom text merge.
- **Delete versus offline edit:** the record stays deleted, an edited copy is kept recoverably, and the user is warned. Restoring it is a deliberate action.
- **Connecting existing local data to existing cloud data:** offer exactly three choices: merge and sync, replace local with cloud and sync, or replace cloud with local and sync. Cancel leaves local mode unchanged.
- **Replacement and reset:** keep pre-change recovery data. Another device's stale pending changes must not undo a cloud replacement. Any undo must preserve later edits rather than blindly restoring an old snapshot. The reset/rebootstrap strategy needs explicit validation.
- **Competing full-dataset replacements:** confirmation is tied to the reviewed cloud base. If another replacement changes that base before commit, stop and reopen the merge/keep-cloud/keep-local dialogue against the latest cloud data, preserving local work and requiring fresh confirmation. The protocol must prove race-safe base validation/publication.
- **Returning after replacement:** pause old-generation publication, preserve local work and show the same merge/keep-cloud/keep-local dialogue as first connection. Applying a choice requires a preview and confirmation; cancel preserves local data with publication paused. A deliberate merge must produce valid current-generation operations rather than replaying the old outbox unchanged.
- **History-aware merge:** use shared record identity and causal history to accept changes made after an unchanged base and combine independent fields. Keep genuine competing changes as conflicts. Choosing merge does not restore explicit deletions; preserve concurrent edits recoverably. Suggested matching of separately created records requires confirmation; labels alone are not identity.
- **Account switching:** preserve each account's local workspace and pending work separately, with no cross-account publication.
- **Sign-out:** attempt a final two-way sync, publishing pending local edits and downloading the latest structured data/note content, then disconnect Drive and continue using the retained workspace locally. Binary downloads may be optional. If sync fails or the device is offline, offer retry/cancel or explicit disconnect using cached data, warning about stale data/unuploaded work. Preserve unconfirmed edits and account provenance for safe reconnection/isolation.
- **Recovery retention:** provisionally 30 days, subject to review, for deleted items, alternatives, replacement/merge recovery copies and note revisions. Expiry details and cleanup need validation. Retain sync metadata beyond user-visible expiry where necessary for safe stale-device handling.
- **Format compatibility:** support older data/operation formats through version readers/migrations. The supported version range and newer-format handling remain to be specified before release; the full policy is deferred during pre-release validation. Unknown payloads are retained rather than destructively rewritten.

**Why:** Students edit on several devices, often offline. These rules make sure no work is silently lost and that conflicts stay visible without interrupting the user.

**Protocol:** devices exchange immutable, bounded change batches through Drive, with checkpoints as disposable caches. Edit order uses hybrid logical clocks, and each structured field is a multi-value register whose losing heads are kept as alternatives. Child records own their membership (for example `Slot.timetableId`), so no shared list is overwritten. Each note has its own Yjs document. The full design is in [sync contracts](schemas/sync-contracts.md).

**Implementation:** `src/sync` contains the reusable pure task create/patch decoder, causal field projection, immutable receive state, scoped sequence/HLC authoring and validated snapshot restore/recovery. Deterministic three-replica tests cover field convergence and metadata/restart failure schedules through a serialized atomic-image simulator. That simulator does not prove real database durability or tab locking. The core is not connected to the local task repository or Drive. Deletion/restoration, replacement, publication/account/disconnect and note-body sync remain unimplemented. The [first-stage wire schema](schemas/task-operation.schema.json) is structural; runtime decoding also checks deadline/clock consistency and causal validation checks dependencies.

**Why this protocol:** immutable batches never overwrite each other, so concurrent uploads from several devices are safe without multi-file transactions, which Drive doesn't offer. Hybrid logical clocks give every device the same order even when device clocks disagree.

<a id="adl-010"></a>

## ADL-010: Tiptap, Markdown and Yjs for notes

**Decision:** Notes use Tiptap 3 with `@tiptap/markdown` for visual editing and Markdown round-tripping, and Yjs for collaborative merging.

**Why:**

- Tiptap gives an approachable visual editor, and its Markdown extension supports optional raw Markdown editing.
- Yjs is a proven CRDT. Offline edits to the same note from several devices merge automatically instead of overwriting each other.
- **Tiptap over Milkdown:** both were compared in a feasibility spike. Tiptap passed every round-trip, merge, security and keyboard check with less glue code. Its maths, checklist and image support come from existing extensions, and it drops raw HTML instead of storing it. Milkdown's bundle was about 20 kB gzip smaller, but it:
  - needed custom maths and checkbox code;
  - had a cross-device table-attribute bug that stopped documents from converging;
  - turned "Costs $5 and $10" into an equation, which is fixable only at the parser level.

**Constraints:**

- Allow only formatting that survives the visual-to-Markdown round trip. Markdown follows CommonMark with GFM tables and task lists, plus `$…$`/`$$…$$` maths.
- Keep note history around conversions. Source mode must not discard edits merged from another device.
- Note bodies are stored separately from note metadata ([ADL-014](#adl-014)). Pasted images become attachments referenced as `attachment:<id>`, never inline base64.
- History uses explicit revisions with Yjs garbage collection on: a revision is saved before a source-mode switch, before a restore, and at most hourly while editing.

**Implementation notes from the spike:**

- **Extensions:** `StarterKit` (with `underline: false` and `undoRedo: false`, because Yjs undo is used instead), `Markdown`, `TableKit` (`resizable: false`), `TaskList`, `TaskItem` (`nested: true`), `Image` (`allowBase64: false`, plus a node view that resolves attachment references), `BlockMath` with KaTeX, `FileHandler` and `Collaboration`.
- **Yjs initial render:** the binding renders its first state on a timer, so edits made immediately after creating the editor can be overwritten.
- **Inline maths:** replace `InlineMath`'s tokenizer with the Pandoc rule `/^\$(?![\s$])((?:\\\$|[^$])*?[^\s\\])\$(?![\d$])/`, so `$5 and $10` stays text.
- **Escaping `$`:** when writing Markdown, escape a `$` as `\$` only where it would otherwise start or end maths. Round-trip tests must cover:
  - `$x$` typed in the visual editor;
  - `$10`, `$5 and $10` and `$5,$10`;
  - `\$x\$` typed in Markdown;
  - `$E = mc^2$` becoming an equation and back.
- **Data URLs:** `allowBase64: false` covers only HTML paste. A small ProseMirror plugin must also strip `data:` images from pasted slices and from every transaction, which covers Markdown import.
- **Source-mode merge candidate:** diff top-level blocks against the live document, apply each change as its own transaction, and use word-level replacements for plain paragraphs. Keep a recovery copy when a block also changed remotely. It passed five scenarios in the spike but is not yet selected.
- **Android input:** Gboard checks passed in Chrome. Still to check in the app WebView: the typing line staying above the keyboard, real composition-language input, Samsung Keyboard and screen readers.

<a id="adl-011"></a>

## ADL-011: Gemini for timetable parsing

**Decision:** Use Gemini to parse timetable images through a small protected server that holds the API key, validates requests and enforces size and rate limits. No developer key is distributed in the app. The server is independent of Drive sync and never stores user data.

**Why:** Gemini's free tier covers the initial small scale (personal use and friends) at no cost.

**Constraints:**

- Parsing works without Google sign-in, but requires internet access.
- Show actionable quota and error states. Manual entry always remains available.
- Treat model output as untrusted. Validate it, and let the user review and correct it before saving.
- Parsing results are review drafts, separate from canonical records. Accepting a draft has a stable import ID, so retries never duplicate modules, slots or tasks.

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
- Each handbook has one timetable. Each slot names its timetable through `timetableId`, and its module belongs to that timetable's handbook. The timetable stores no slot list, so slots added on different devices never overwrite each other.
- `Task.moduleId: null` means intentionally unassigned (general inbox). A non-null ID that is temporarily unresolved during partial sync is a different state and must not be cleared.
- Each module has one notebook. Each dataset has one general notebook (`moduleId: null`), which is outside handbook filtering. Folders and their notes belong to the same notebook; reject folder cycles. `Note.folderId: null` places a note at the notebook root. Each note owns one note document.
- Each attachment has at least one local version, which may still be waiting to upload. Versions are immutable. Verify byte size and SHA-256 against the actual bytes. Re-importing an annotated PDF creates a new version.
- Content links connect modules, tasks, notes and attachments through typed `{ type, id }` references. Their endpoints must exist (or stay visibly unresolved during partial sync). Reject self-links and duplicate directed pairs. Links confer no ownership and no cascading deletion.

### Tasks and deadlines

- Task status is `pending`, `ongoing` or `done`. Turning Ongoing off changes only how tasks are displayed; it never rewrites stored `ongoing` values.
- The task type is stored in `Task.category` (shown as "Type" in the UI). The master list has the identifiers `assignment`, `quiz`, `exam`, `tutorial`, `homework`, `admin` and `event`. Each education level offers a subset ([PRODUCT.md](PRODUCT.md#tasks)). The list can grow.
- A deadline is one atomic value. An omitted input time resolves to `23:59` before storage, and stored times have minute precision. The deadline stores the originating IANA timezone, the entered local date/time and the UTC instant, which must agree. Resolve ambiguous or nonexistent local times explicitly. Display uses the viewer's current timezone; changing it does not edit the deadline.

### Timetable

- Slots store local times for any of the seven weekdays. There are no weekday, time-of-day or institution-specific restrictions.
- A class that crosses midnight is stored as two slots: one ending at the end of its start day, and one starting at 00:00 on the next day.
- Week patterns are all, odd, even or an explicit list of positive teaching-week numbers. `weekPattern: null` means unknown and needs review; it never silently means all weeks. Validate week numbers against the academic calendar.
- Breaks, reading/exam periods and single-day exceptions are academic-calendar rules that apply to every class. There are no per-class date cancellations or overrides.
- Missing source details (venue, class type, group) stay `null`; never fabricate them.
- Validate real dates, timezones and ordered ranges. Do not impose one institution's calendar rules globally.

### Content references

- `contentRef` on note documents and attachment versions identifies separately stored content. It is never inline base64, a device path or a provider-specific ID. Local and remote location mappings are separate infrastructure data.
- Task create/patch envelopes have a [JSON schema](schemas/task-operation.schema.json), runtime decoding and causal field simulation. Later lifecycle/note operations, reset generations and recovery manifests still need schemas and validation before implementation. Parsing drafts, academic-calendar records and device caches also need contracts before those behaviours are implemented. The broader protocol is in [sync contracts](schemas/sync-contracts.md).
- An export/restore package needs referenced content and its own versioned manifest in addition to AppData.

### Queries

Shared queries assemble ID-linked records for screens, for example a task with its resolved module. Query results are never stored or synced. The selected handbook is a device preference.

### Diagram legend

Association diagrams show domain relationships, not object pointers. The record/query diagram shows storage IDs. Fields are partial. `0..1` is optional and `0..*` is any number. Composition means ownership, not immediate physical deletion of recovery data.

<a id="adl-015"></a>

## ADL-015: Testing

**Decision:** Domain and storage tests use Node's built-in test runner with `tsx` (`npm test`). Shared transaction and repository tests use real Node SQLite; native and worker driver tests mock only their platform boundary. `npm run typecheck` checks the tests too, because `tsx` doesn't check types.

**Why:** Node's runner needs no extra framework. Running repositories against real SQLite catches transaction and migration bugs that mocks would hide.

- Keep pure domain/sync tests separate from rendering, browser and native checks.
- Real browser storage is checked with `tests/taskRepository.browser.html`, including two tabs.
- Android storage is checked with an instrumentation test and `tests/androidSqliteLifecycle.mjs`, which covers an offline force-stop and reboot. Both save an undated task through the Add task form, then read the rows through the SQLite plugin.
- Full-storage checks use a deterministic SQLite size limit rather than filling the disk.
- Never use uninstall or clearing app data as an upgrade or retention test.
- No rendering-test framework is selected; add one only for a concrete need.

<a id="adl-016"></a>

## ADL-016: Security, privacy and cost

- Keep developer API keys and OAuth secrets out of distributed code, exports and logs. Use the platform's credential storage and the minimum necessary permissions.
- Treat AI output, Markdown, imported documents and synced payloads as untrusted. Validate structures and render content safely.
- Do not log note text, attachments or tokens in routine diagnostics.
- A free library does not imply free hosting or public-scale operation. Check licences and paid-feature limits before adopting a dependency.
- Define retention, restore and sign-out/clearing behaviour before implementing destructive recovery operations. App-visible recovery periods and sync-history retention are separate concerns.

## Open decisions

- **Web hosting:** which provider. It must serve COOP/COEP headers for SQLite OPFS and work with the Google sign-in flow.
- **Parsing server:** where it runs (serverless function or small server), and how anonymous requests are admitted and rate-limited.
- **Production Google credentials:** persistent sign-in and automatic renewal on web and Android. The browser token model used in the spike can't renew unattended; a server-assisted authorization-code flow is one candidate.
- **Sync validation:** reset/rebootstrap with generations, and simulated multi-device convergence and replacement before building features on sync.
- **Recovery expiry and pruning:** a provisional 30-day recovery period is selected in [sync contracts §11](schemas/sync-contracts.md#11-retention). Expiry starting points, safe causal/tombstone retention, storage limits and low-space behaviour remain open.
- **Note storage:** Yjs persistence and transport over Drive, how raw Markdown source mode merges with Yjs, and note recovery history.
- **Disconnect files and clearing:** exact binary-download choices and destructive clearing controls. Sign-out attempts final two-way sync and permits explicit cached-data disconnect after failure, retaining a usable local workspace and unconfirmed work.
- **Export and restore:** package format, and attachment offline-content contracts.
- **Query API:** task post-commit subscriptions and cross-tab refresh notifications are implemented. List/detail queries, resolved relationships and their screen-facing loading/error/refresh interface remain to be defined as features require them.
- **End-of-day encoding:** how the first slot of a split overnight class encodes its end time. `localTime` currently stops at 23:59.
