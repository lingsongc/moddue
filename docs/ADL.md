# Moddue Architecture and Decision Log (ADL)

Consolidated and reviewed 1 December 2026. This is the canonical decision record for this checkout. Original decision dates are retained where known; the review date is not an invented approval date. Confirmed direction, provisional review values, historical outcomes and disposable prototype choices are distinct. Selection does not imply implementation or acceptance.

Each topic has one canonical entry. Older overlapping IDs remain as anchors at their replacement entry; the migration table below preserves traceability. Contributor workflow stays in ignored AGENTS.md; schemas and diagrams remain executable contracts and visual references. See the [preservation review](adl-review.md) for source coverage, recovered omissions and unresolved conflicts.

## Index

- [ADL-001: Checkout scope and selected foundations](#adl-001)
- [ADL-002: Product scope and priorities](#adl-002)
- [ADL-003: Offline, account and synchronisation rules](#adl-003)
- [ADL-004: Domain and workflow rules](#adl-004)
- [ADL-005: Architecture and file responsibilities](#adl-005)
- [ADL-006: TypeScript organisation and comments](#adl-006)
- [ADL-007: Accessibility and preview scope](#adl-007)
- [ADL-008: Security, cost and recovery](#adl-008)
- [ADL-009: Mobile navigation and current Add task actions](#adl-009)
- [ADL-010: Desktop navigation and shared form ownership](#adl-010)
- [ADL-011: Guided task form and honest unsaved state](#adl-011)
- [ADL-012: Dialogs, menus, tabs, badges and loading](#adl-012)
- [ADL-013: Home naming, widgets and surface grouping](#adl-013)
- [ADL-014: Colours](#adl-014)
- [ADL-015: Calendar and task-board interactions](#adl-015)
- [ADL-016: Selection controls — confirmed direction, dimensions open](#adl-016)
- [ADL-017: Typography](#adl-017)
- [ADL-018: Buttons — confirmed style](#adl-018)
- [ADL-019: Form fields — current specification](#adl-019)
- [ADL-020: v1 storage representation and domain invariants](#adl-020)
- [ADL-042: Drive feasibility probe boundaries](#adl-042)
- [ADL-049: Historical SQLite review outcomes and importer removal](#adl-049)

<a id="adl-001"></a>

## ADL-001: Checkout scope and selected foundations

**Status:** Accepted; foundation integrations absent from this checkout.

**Source:** AGENTS.md; README.md; package.json.

The shared foundation is TypeScript/React with Vite, React Aria Components directly, custom Moddue components, colocated CSS Modules and CSS custom properties. Do not use shadcn/ui as the foundation. Google Drive is selected for cloud data/files and Gemini for protected parsing without a distributed developer key.

The contributor guidance records Capacitor 8.6.2 for Android, SQLite via @sqlite.org/sqlite-wasm 3.54.1-build1 with worker/OPFS on web and @capacitor-community/sqlite 8.1.1 on Android, shared repositories/transactions/migrations, and Node's test runner plus tsx for domain/storage tests. It records Tiptap 3 with @tiptap/markdown and Yjs collaboration selected on 22 November 2026. These are selections, not installed features in this UI checkout. The old IndexedDB prototype and one-time importer were removed on 21 November; no legacy importer is required. Future schemas still need migrations.

This checkout currently contains the browser UI, schema contracts and diagrams. Its package.json has dev, typecheck, build and preview scripts, with no test script or native/storage/editor dependencies. The old modulo repository is reference material. Historical branch/stash notes do not establish current implementation. Foundation integration and unresolved contracts are tracked by [GitHub #1](https://github.com/lingsongc/moddue/issues/1), [GitHub #2](https://github.com/lingsongc/moddue/issues/2), [GitHub #3](https://github.com/lingsongc/moddue/issues/3) and [GitHub #11](https://github.com/lingsongc/moddue/issues/11).

Use Node.js 24 LTS and npm for development. The selected Android wrapper generates its native project under `android/` and bundles Vite output from `dist/`. Hosting, source-mode merge method and Yjs persistence/Drive transport are unresolved, tracked in [GitHub #3](https://github.com/lingsongc/moddue/issues/3) and [GitHub #11](https://github.com/lingsongc/moddue/issues/11). Do not infer their implementation from the editor spike selection.

<a id="adl-002"></a>

## ADL-002: Product scope and priorities

**Status:** Accepted direction; roadmap items remain deferred and unspecified choices remain open.

**Source:** AGENTS.md (local contributor guide).

- Initial targets are browser and Android APK with one shared feature/domain codebase. Thin platform adapters are allowed. Desktop packaging and other platforms are separate decisions.
- Initial audience is personal use and friends, with future expansion to public users. There is no cross-user content sharing.
- Prioritise sync/conflicts, timetable parsing, tasks, deadline calendar, module separation and notes, with necessary file/offline support.
- GPA, study sessions and internship tracking are lower priority. Recurring assignments and reminders follow the core release.
- Syllabus assessment-weight extraction, home customisation, in-app PDF annotation and semantic search remain roadmap items tracked by [GitHub #10](https://github.com/lingsongc/moddue/issues/10).
- Start with university use. Preserve weekends and all supported imported class information. Other institutions and education levels must be possible later without globally imposing NUS rules.

iOS and Windows compatibility are design considerations, not authorised release targets. The importer and migration decision is recorded once in [ADL-001](#adl-001).

<a id="adl-003"></a>

## ADL-003: Offline, account and synchronisation rules

**Status:** Accepted reliability requirements; protocol validation remains open.

**Source:** AGENTS.md (local contributor guide).

- Support full local-only use without Google sign-in. Connecting Google is optional and enables Drive sync.
- Keep editing enabled during connection loss. Never require a successful cloud request for an ordinary local save. Save locally first, queue changes durably and retry while the app is open, foregrounded or reconnected. Closed-app sync is not required.
- Store changes and their pending sync operations atomically in local storage. Use stable identities and idempotent processing; replay and retry must not duplicate user work.
- Replace the old single all-data JSON save with a multi-file sync design. Splitting files alone does not establish race safety; validate the selected protocol before feature expansion.
- Merge changes to different fields. For competing structured values, apply last-write-wins using immutable edit-order metadata, not reconnect/upload time. Preserve the alternative and expose it through a small nonblocking warning.
- Automatically merge authored-note text through a proven integration and keep recovery history. Do not apply whole-document last-write-wins to note bodies or invent an untested text merge algorithm.
- When deletion conflicts with an offline edit, keep the normal record deleted, preserve a recoverable edited copy and warn. Restoration must be deliberate.
- Keep one active cloud dataset per Google account. Recovery snapshots are backups, not parallel user-selectable cloud workspaces.
- On connecting existing local data to existing Drive data, offer exactly three data actions: merge and sync; replace local with cloud and sync; replace cloud with local and sync. Cancel leaves local mode unchanged.
- Preserve pre-change recovery data. Any eventual undo must preserve later edits rather than restore a stale whole-workspace snapshot blindly.
- Ensure cloud replacement cannot be undone accidentally by another device's old pending changes. A reset/rebootstrap strategy needs explicit validation.
- Keep accounts and their pending edits isolated. Never infer empty cloud data from a failed or unauthorised request.
- Do not claim every device is up to date merely because this device uploaded successfully. Report local-save and sync states separately.

<a id="adl-004"></a>

## ADL-004: Domain and workflow rules

**Status:** Accepted product behaviour; explicitly named roadmap features remain deferred.

**Source:** AGENTS.md (local contributor guide).

- Organise notes into module folders plus a general notebook. Tags and backlinks can follow later.
- The calendar shows deadlines, including administrative work. Class sessions belong in the timetable; unrelated personal events are not selected calendar scope.
- Retain image timetable parsing, review/correction, manual entry and odd/even-week support. Never silently omit weekend classes or fabricate missing source details.
- Initial online academic-calendar scope is break information from official NUS calendars where feasible. Preserve manual corrections and offline cache; no full NUSMods import is required.
- Keep academic-calendar identity explicit by institution, year, term and applicable programme/education level. Distinguish breaks, reading/exam periods and individual exceptions.
- Notes need approachable visual editing plus optional raw Markdown, with tables, code blocks, equations, images and checklists. Restrict formatting to the subset that survives visual/Markdown round-tripping; omit advanced table formatting initially.
- Preserve note history around conversions. Source mode must not silently discard edits merged from another device.
- Parsing may be used without Google sign-in at the initial small scale. It requires internet and practical service limits; keep manual alternatives for unavailable/exhausted parsing.
- Future semantic search targets the user's own authored notes across modules/semesters. Do not assume attached PDFs/OCR or generated answers are included. Keep stable note IDs and a clean text-extraction boundary without prematurely adding a vector service.
- Internal campus shuttle-bus information is a future feature, with NUS the initial provider candidate. Validate current API access and capabilities before promising live arrivals; provider research does not select a new technology. Do not treat cached estimates as live or sync public arrival streams through personal Drive data.

Modules, notebook ownership, general inbox, attachment versions and deadline values are defined in [ADL-020](#adl-020). Navigation is defined in [ADL-009](#adl-009) and [ADL-010](#adl-010); default Home widgets and customisation are in [ADL-013](#adl-013). Attachment bytes download on demand and support file/module offline pinning. The initial PDF workflow uses external annotation followed by explicit re-import as a new immutable version; universal external-editor save-back is not promised.

### Task and class types — confirmed starting lists, 1 December 2026

Task types are **Assignments, Quiz, Exam, Tutorial, Homework, Admin, Event**. Class types are **Lab, Tutorial, Recitation, Lecture, Sectional**. Both lists may grow; education levels use applicable subsets. The exact per-level mappings, internal identifiers and future additions remain to be specified. These labels do not impose a closed global enum or silently rename existing stored values. Colour vocabulary remains open.

<a id="adl-005"></a>

## ADL-005: Architecture and file responsibilities

**Status:** Accepted architecture conventions.

**Source:** AGENTS.md (local contributor guide).

- Separate feature UI, domain rules, local repositories, sync protocol, provider integrations and platform adapters.
- UI components must not call Drive directly or own reconciliation rules.
- Keep the local database as the ordinary source for screens; avoid maintaining a second mutable global copy of every record without a demonstrated need.
- Keep storage and network boundaries explicit so local persistence and sync can be tested without rendering React or calling real services.
- Prefer feature-owned folders and colocated components, hooks, styles and domain helpers when ownership is clear. Keep genuinely shared UI primitives and design tokens separate.
- Shared product-neutral UI stays in `src/components`. Feature-owned components belong in `src/features/<feature>/components` with colocated styles. Reserve TaskCard for Tasks; HomeWidget ownership is specified in [ADL-013](#adl-013); reuse across screens does not by itself change ownership or justify moving a component into shared UI. Shared-component work covers product-neutral UI; feature workflows/designs belong in the product planning/design documents.
- Keep files focused, but do not create an abstraction or separate module for every trivial helper. Extract repeated logic or substantial responsibilities when it improves clarity.
- Follow the selected foundations in [ADL-001](#adl-001). Unselected conventions or dependencies remain open; do not silently promote candidates to requirements.
- Keep externally derived data and indexes distinguishable from canonical user records. A failed refresh must not erase user changes.
- Introduce only dependencies whose role is concrete and reviewed against the project's cost and maintenance constraints.

<a id="adl-006"></a>

## ADL-006: TypeScript organisation and comments

**Status:** Accepted contributor conventions; durable decisions belong in this log, current mechanism comments may remain in source.

**Source:** AGENTS.md (local contributor guide).

- In a module with one primary export, keep imports, types and static configuration above it; private file-level helpers may follow it.
- Keep state/ref-dependent callbacks near their use. Utility modules with multiple peer exports may use dependency-based ordering.
- Prefer explicit domain types at persistence, sync, import and integration boundaries; validate untrusted runtime input rather than trusting a TypeScript annotation.
- Add concise comments where intent, ownership, conflict handling, failure recovery, platform behaviour or a non-obvious choice needs explanation.
- Do not narrate ordinary JSX, simple assignments or obvious helpers. Comments should explain the reason a future maintainer needs.
- Preserve user-edited names and coding conventions. Do not perform broad renames, formatting rewrites or normalisation without a clear reason/request.

<a id="adl-007"></a>

## ADL-007: Accessibility and preview scope

**Status:** Accepted requirements; native acceptance remains separate.

**Source:** AGENTS.md (local contributor guide).

- Desktop supports keyboard use and comfortable note writing; Android/mobile supports touch, on-screen keyboards, quick task capture and readable timetable/deadline views.
- App touch areas are at least **48×48** (CSS pixels on web, density-independent units in native adapters), even for a 40px visible control. Reserve nonoverlapping space and check the expanded hit region. Larger mobile visual defaults will be settled during testing (1 December 2026); retain the shared defaults until then.
- Provide visible focus, accessible labels, useful error announcements, adequate contrast and practical touch targets. React Aria adoption alone does not establish accessibility. Component borders/focus indicators are 2px; component-specific geometry lives in [ADL-012](#adl-012), [ADL-016](#adl-016), [ADL-018](#adl-018) and [ADL-019](#adl-019).
- Show offline/sync/conflict status unobtrusively; editing/typing continues through connection loss as specified in [ADL-003](#adl-003).
- Validate real narrow layouts, text scaling, keyboard appearance and screen readers. Browser resizing does not replace Android lifecycle/input acceptance; see [GitHub #6](https://github.com/lingsongc/moddue/issues/6).
- Honour reduced-motion preferences in every animated component. Do not add portfolio slideshow stages, scene coordinators, animation clocks or fixed viewport rules.
- Personal component previews contain only requested components and sliders: no headers, sidebars, decorative sections or detailed specification panels. The previous catalogue was deleted; preserve reusable components and decisions. Establish visual references/tokens before expanding product UI; a component library does not settle page design.

<a id="adl-008"></a>

## ADL-008: Security, cost and recovery

**Status:** Accepted security, cost and recovery constraints.

**Source:** AGENTS.md (local contributor guide).

- Keep developer API keys and OAuth secrets out of distributed code, exports and logs. Use the selected platform's credential handling and minimum necessary permissions.
- Treat AI output, Markdown, imported documents and synced payloads as untrusted. Validate structures and safely render content.
- Avoid logging private note text, attachments or tokens in routine diagnostics.
- Free-tier parsing limits are acceptable initially; show actionable quota/error states and preserve manual operation.
- Do not assume a free library implies free unlimited hosting or public-scale operation. Check dependency licences and paid feature boundaries before selection.
- Browser/device storage can be removed or exhausted. Do not present local persistence or Drive sync as a guaranteed independent backup.
- Define retention, restore and sign-out/clearing behaviour before implementing destructive recovery operations. App-visible recovery periods and sync-history retention are different concerns.

<a id="adl-009"></a>
<a id="adl-038"></a>
<a id="adl-048"></a>

## ADL-009: Mobile navigation and current Add task actions

**Status:** Accepted; 27 November 2026 supersedes the 26 November submit-tick trial.

**Source:** docs/plan/bottom-navigation.md; docs/plan/desktop-navigation.md; docs/DESIGN.md; src/layout/BottomNavigation. Consolidated sources: src/layout/BottomNavigation/BottomNavigation.tsx; spikes/navigation/bottom-navigation.html.

Below 768px use Home, Calendar, Add task, Notes and More (the More apps destination). The four destination controls are disabled/outlined in this increment. Only the centre action opens #/add-task from Home.

The bar body is 64px plus safe-area inset with 24px top outer radii. Its 52px square has 19.5px radius and rotates 45 degrees with an upright icon; left/right tips meet the bar top. The cutout offsets the rounded diamond by 8px with 4px top-join fillets and a transparent gap. Semicircle and narrower-gap experiments were rejected. Use personalised home/calendar/notebook/grid-squares SVGs from `public/icons` and Keyline plus/cancel icons at 24px. Keyline strokes default to 2px. Destination labels are 11px; the centre button has no visible label. See [icon usage](#icon-pack-and-personalised-assets).

On Add task, the centre becomes ×, accessible name “Cancel task”, and cancels/discards the draft. Submit with the sentence-case “Add task” button at the bottom of the form. Browser Back discards the draft; reopening starts fresh. The earlier accept tick, top-left Cancel and above-navbar Cancel trial are superseded.

App starts at Home. Home's central action has the accessible name “Add task”. The 8px cutout/4px join geometry also applies to the ignored navigation reference; it is the same decision, not another variant. Full Timetable is reached through More apps rather than a dedicated bottom slot; More apps exposes every available internal feature regardless of fixed navigation slots.

<a id="adl-010"></a>
<a id="adl-039"></a>

## ADL-010: Desktop navigation and shared form ownership

**Status:** Accepted layout; 768px and 240px/72px confirmed on 1 December 2026, adjustable during tuning.

**Source:** docs/plan/desktop-navigation.md; docs/DESIGN.md. Consolidated sources: src/layout/SidebarNavigation/SidebarNavigation.module.css.

Use an expanded/compressed sidebar, initially expanded. Expanded wordmark and collapse share a row; compressed M has expand below it. Reserve both header rows in either state so Add task and navigation retain vertical positions. Add task precedes navigation and becomes plus-only when compressed. Keep icons at fixed horizontal positions; 20px icons with 2px strokes use the shared Button override (the shared default stays 16px). The 10px inset centres a 20px icon in the 40px compressed button. Centre the toggle with the icon-button layout.

Navigation rows have 48px pitch, 40px visible buttons and nonoverlapping 48px hit areas. Default rows are transparent; hover is filled and active uses tonal background with accent foreground. Add task remains filled accent. Compressed controls have right-side hover/focus tooltips. Home is current; other destinations remain unavailable.

The general desktop Add task entry opens a dialog; mobile uses a dedicated page. Calendar entry is the explicit exception: open a date-prefilled page and return to Calendar on submit or cancel, as selected on 1 December 2026 in [ADL-015](#adl-015). Keep one shared form in a mounted state owner across breakpoint changes, including controlled module/type selections. Dialog footer has Cancel and Add task; omit the header Close only for Add task, keeping shared Dialog's default Close. Escape/backdrop dismissal and focus return remain available.

The implementation defaults are **240px expanded / 72px compressed** at a **768px breakpoint**. Web and mobile have substantially different page/shell compositions while sharing components and domain behaviour (27 November). A stretched phone layout is not the approved web design; other page arrangements and breakpoints remain open. Keep separate sidebar/dialog components and a single form. Prior integration checks recorded nested date popups dismissing before the modal on Escape and focus returning to Add task, including across a resize; preserve those interaction expectations.

<a id="adl-011"></a>
<a id="adl-037"></a>

## ADL-011: Guided task form and honest unsaved state

**Status:** Accepted draft-only UI; persistence follow-up in GitHub #1.

**Source:** docs/DESIGN.md; docs/plan/bottom-navigation.md; README.md; src/features/tasks/pages/AddTaskPage.tsx. Consolidated sources: src/features/tasks/pages/AddTaskPage.tsx.

Use shared TextField, Selector, Switch, DatePicker and TimePicker. Required title, Module (default General) and Type precede an optional deadline section; date and time are required while enabled, time starts at 23:59. Do not display Organise, timezone text, default-time help or optional tags on Module/Time. Pair Module/Type and Date/Time in two columns, stacking at 420px or less. General is the only module until real records exist; the current UI type options predate the starting vocabulary selected in [ADL-004](#adl-004).

Invalid submission retains the draft and focuses the missing field. Valid submission also retains the draft and reports saving unavailable. Do not imply persistence. Deadline values survive off/on within the open form. Hidden timezone text does not remove the originating-zone/instant contract. [GitHub #1](https://github.com/lingsongc/moddue/issues/1) owns persistence and conversion work.

Keep the form lazy-loaded/on demand. The Guided mockup was selected because it reuses the existing visual/component system (26 November). Browser/native form association connects the desktop footer submit button to the shared form. This UI increment does not select or install foundation integrations or a rendering-test framework.

### Deadline input versus stored value

The product contract allows an omitted input time and resolves it to 23:59 before storage ([ADL-020](#adl-020)). The selected form pre-fills 23:59 and requires a nonempty time while the deadline is enabled. That validation does not make a deadline mandatory and does not remove the defaulting rule for other input paths. Hidden timezone text changes presentation only.

### Superseded preview behaviour

The removed field preview used height 52px with a 48–64px slider and font 16px with a 14–20px slider; radius followed height without its own slider. Title and task type were required. It made module/date/time optional, revealed a text field for Other module, validated Title on blur, defaulted missing time on date selection, cleared/disabled time when date cleared, and left a cleared time omitted for domain defaulting. Those were preview behaviours, not current product form requirements. Current Module/Time validation, layout and submission actions above supersede them. The earlier optional-module/type Organise layout and 360px stacking trial were replaced by the required fields and 420px pairing breakpoint. Original references were the [old Android task form](https://github.com/yujiankoh/modulo/blob/main/app/app/src/main/java/com/example/modulo/pages/AddTaskPage.kt) and [old web task form](https://github.com/yujiankoh/modulo/blob/main/web/task.js); they are reference material only.

<a id="adl-012"></a>
<a id="adl-024"></a>
<a id="adl-025"></a>
<a id="adl-031"></a>
<a id="adl-032"></a>
<a id="adl-035"></a>
<a id="adl-036"></a>

## ADL-012: Dialogs, menus, tabs, badges and loading

**Status:** Confirmed choices and explicitly provisional review values are distinguished below.

**Source:** docs/DESIGN.md. Consolidated sources: src/components/Dialog/Dialog.module.css; src/components/Dialog/Dialog.tsx; src/components/InlineNotice/InlineNotice.module.css; src/components/Loading/ProgressBar.tsx; src/components/Tabs/Tabs.module.css; src/components/Tabs/Tabs.tsx.

- Dialogs: centred, 400px small/720px large maximum widths, 24px padding/radius, bounded scrolling and visible Close. The React Aria modal boundary matches the visible surface so backdrop dismissal works beside and above it. Footers may contain grouping wrappers/help text; expanded hit areas belong only to actual shared action buttons. This provisional shared example does not settle the calendar's mobile presentation. Dirty dismissal stays with the owner.
- Action menu: 8px popup padding, 16px outer radius, 8px inner radius, at least 48px option rows. User refinement: use compact, vertically centred dots; use Keyline MoreHorizontal through the shared Icon component.
- Tabs: use one segmented treatment for all tabs; remove the underline treatment and its preview. User requested a more visible active background; primary fill with white text is the current review choice. The visible tab box is now 40px high with 15px radius (height × 3/8), with reserved, non-overlapping targets at least 48px high/wide. Missing selection falls back to the first enabled item; owners reconcile controlled selection.
- Status badges: user requested coloured backgrounds instead of outlines and the same rounded-corner rule (3/8 of nominal height), with icons equally inset from the top, left and bottom. Current review dimensions are 32px nominal height, 12px radius, 16px icon, 2px transparent border, 6px top/bottom/left padding and 10px right padding, with 16px text line height. This places the icon 8px from the top/left/bottom at default single-line height. Semantic backgrounds use the existing tone background tokens; neutral uses the border colour as a fill with main-text foreground. Notices retain their separate plain icon/body/action layout.

The review dimensions/colours above came from 20–21 November and do not settle unfinished visuals. Text/status badges and notices still require redesign: neither side-marker nor tinted notice is an approved final treatment. The existing plain notice uses icon/body/action and changes only message colour by tone. Owners choose announcement behaviour; visible noninteractive badge text carries its meaning. Functional accessibility remains required; see [GitHub #7](https://github.com/lingsongc/moddue/issues/7). On 1 December the user deferred final choices for selection controls, badges/notices, provisional component geometry, loading, semantic colours, progress colours and typography/spacing to an upcoming design discussion; no deadline or final values were selected.

Dialog dismissal/focus belongs to React Aria; the owner may reject dirty-state dismissal. Shared Dialog shows Close by default; Add task's explicit exception is in [ADL-010](#adl-010). Actual dialog footer buttons have a relative border box; the documented implementation uses inset −6px to expand each 40px control while 4px margins reserve space. Footer wrappers/help are not buttons and must not inherit expanded hit areas. Integration must still meet the nonoverlap rule in [ADL-007](#adl-007).

Tabs fall back to the first enabled item when supplied/default/internal selection is missing or disabled. Controlled owners reconcile their own selectedKey. Transparent expanded targets use reserved margins rather than overlapping neighbouring tabs.

The ring spinner has confirmed 16px size/2px stroke, current foreground and 8px label gap, with icon-size overrides. A standalone spinner needs an accessible label. One-second rotation is provisional and becomes static under reduced motion. Pending Button preserves its label/width while replacing/reserving the icon slot; broader spinner placement remains open under [GitHub #7](https://github.com/lingsongc/moddue/issues/7). The progress track is provisionally 8px high/4px radius. Progress owners provide measured values; missing/nonfinite values, invalid maxima or explicitly indeterminate state render indeterminate instead of fabricating progress.

<a id="adl-013"></a>

## ADL-013: Home naming, widgets and surface grouping

**Status:** Accepted Home/layout direction; detailed arrangements remain open.

**Source:** docs/DESIGN.md.

Use **Home** for the landing page, navigation label and page title. Its feature-owned unboxed section component is **HomeWidget**, outside the shared component library; individual widgets retain tool names such as Tasks and Timetable. TaskCard remains Tasks-owned ([ADL-005](#adl-005)).

Home widgets are unboxed feature sections separated by spacing, with a tool title, a button opening its feature page and content. Do not add enclosing card backgrounds, borders or shadows. Include Timetable in the default Home. Home sections/items are reorderable and support full widgets plus quick links; quick links reach the same destinations as More apps. Exact header actions, spacing/content layouts, arrangement, resizing, layout sync and delivery priority will be settled during implementation, as directed on 1 December 2026; track them under [GitHub #7](https://github.com/lingsongc/moddue/issues/7) and [GitHub #10](https://github.com/lingsongc/moddue/issues/10).

No nested cards anywhere: use spacing, headings and dividers for grouping. Kanban columns are unboxed layout groups containing task cards.

<a id="adl-014"></a>
<a id="adl-041"></a>

## ADL-014: Colours

**Status:** Accepted palette and theme behaviour; additional semantic warning/error/info colours remain provisional.

**Source:** docs/DESIGN.md. Consolidated sources: src/theme.css.

Follow system light/dark appearance by default, with explicit data-theme light/dark overrides. The 27 November accent-code swap supersedes the earlier dark-theme instruction to use the light accent.

There is no separate brand colour. Use the theme's accent for interactive components; semantic success/warning/error/info colours remain independent. “Primary” may name a button's emphasis variant, but does not select a separate colour.

| Role | Light mode | Dark mode |
|---|---|---|
| Background | `#F8FAFC` | `#0E141F` |
| Main text | `#0E141F` | `#F8FAFC` |
| Cards and editor | `#FFFFFF` | `#182233` |
| Accent buttons and selected controls | `#4F46E5` | `#5C6CFF` |
| Button text | `#FFFFFF` | `#FFFFFF` |
| Logo, links, focus and selected icons | `#4F46E5` | `#5C6CFF` |
| Tonal/hover backgrounds | 10% accent mixed into surface | 10% accent mixed into surface |
| Progress and completion | `#0F766E` | `#6CCFC4` |
| Completion backgrounds | `#D1FAE5` | `#153D3A` |
| Secondary text | `#475569` | `#94A3B8` |
| Borders and dividers | `#E2E8F0` | `#334155` |

Semantic CSS properties apply to the root and body-portalled overlays; focus uses the accent through its semantic focus token. The former fixed --primary/brand colour token is retired. Warning/error/info tones remain provisional, as do their review states; component examples do not approve new semantic colours. The palette retains a semantic progress/completion role while the 27 November refinement says shared progress follows accent. Preserve both scopes: the current shared ProgressBar uses accent, and semantic completion/status tokens remain independent. The final product mapping of semantic progress versus completion is unresolved under [GitHub #7](https://github.com/lingsongc/moddue/issues/7).

<a id="adl-015"></a>

## ADL-015: Calendar and task-board interactions

**Status:** Calendar Add task flow confirmed 1 December 2026; phone drawer preferred pending implementation review; status enum remains a proposal.

**Source:** docs/DESIGN.md.

The calendar day view contains date, previous/next-day controls, deadlines and Add task. Task details replace its body with a Back action. As of 1 December 2026, the preferred presentation is a **bottom drawer on phone and a dialog on web**; final design approval awaits viewing the actual implementation. This is a preferred direction, not final visual approval; see [GitHub #7](https://github.com/lingsongc/moddue/issues/7).

Calendar Add task opens a **dedicated page with the selected date prefilled**, on either layout. **Submit or cancel returns to Calendar.** This confirms the earlier calendar-specific page direction and makes it an explicit exception to the general desktop dialog entry in [ADL-010](#adl-010). It supersedes the old assumption that every task entry returns Home. The draft-only UI still cannot claim a persisted submission; failed validation/saving must preserve the draft.

Mobile full-board tasks use tap-only status tabs: Not started, In progress and Completed (two tabs when In progress is disabled). Task-card swipes change status: right advances one active status, left goes back one, and both stop at the ends without wrapping. A fast swipe or sufficient travel commits immediately; a short slow swipe snaps back without changing status. On 1 December the user directed using conventional industry defaults initially and tuning during implementation. Numeric thresholds/feedback will be taken from the chosen gesture implementation and validated on device; no universal numeric standard or new library is selected here. Keep a non-gesture status action. Home widget presentation follows [ADL-013](#adl-013).

For completion status, the user suggested **an enum** on 1 December (“maybe”). Record this as the leading proposal, not a confirmed schema change. The v1 Task schema still stores completed:boolean; enum values, disabled-In-progress behaviour and migration remain to be designed before a schema change ([ADL-020](#adl-020)).

<a id="adl-016"></a>
<a id="adl-033"></a>
<a id="adl-034"></a>

## ADL-016: Selection controls — confirmed direction, dimensions open

**Status:** Accepted control semantics/shape direction; listed draft dimensions and colours remain provisional.

**Source:** docs/DESIGN.md. Consolidated sources: src/components/RadioGroup/RadioGroup.module.css; src/components/RadioGroup/RadioGroup.tsx.

Include shared Checkbox, Switch and RadioGroup components. Checkbox indicators and switch thumbs follow the rounded-square shape direction. Radios use a rounded-square outline with a smaller filled rounded square when selected; exact dimensions, inset and state colours remain open. Preserve each control's checkbox/switch/radio semantics regardless of custom geometry.

The switch rail is a background-colour surface, with inset padding and related corner radii rather than a decorative border/shadow. The separate 2px keyboard focus indicator remains required. Follow the established 3/8-of-height rounded-square direction for the thumb/checkbox; final visible dimensions, marks, colours, rail padding/width and the rail's nested-radius relationship must be specified before implementation. Do not assume field/popover padding applies to the rail. Minimum touch targets remain 48×48 even when visible indicators are smaller.

- Selection indicators: 24px rounded squares with 9px radius. Switch: 20px thumb/7.5px radius, 4px rail inset, 48×28px rail/11.5px radius, no decorative rail outline or shadow. The provisional off rail uses a neutral secondary-colour fill so it remains visible against the page; the off thumb uses the surface colour and the selected thumb is white over primary. Hover uses brightness feedback. Reserve at least 48px targets.

The preceding geometry and secondary-colour off rail are **implemented provisional review values**, not confirmation of the final rail colour/dimensions. The confirmed rail surface/inset/no-border/no-shadow direction above remains the constraint; reconcile its final colour and nested radii under [GitHub #7](https://github.com/lingsongc/moddue/issues/7) rather than treating the prototype fill as approval. The old “specify before implementation” gate coexists with documented draft controls; their existence does not establish final visual approval. RadioGroup defaults to required and vertical, honours the inherited orientation prop, and wraps horizontal options while retaining 48px targets. React Aria owns checkbox/switch/radio keyboard semantics.

<a id="adl-017"></a>
<a id="adl-040"></a>

## ADL-017: Typography

**Status:** Accepted font families and bundling; wider type scale remains open.

**Source:** docs/DESIGN.md. Consolidated sources: src/main.tsx.

Sans-serif only:

- **Urbanist Bold (700):** brand wordmark and headings.
- **Google Sans:** body text and interface controls. Use tabular numbers for aligned numeric displays.

The wider type scale remains open; component defaults are specified in their respective topics.

Google Sans and Urbanist are bundled through `@fontsource-variable/google-sans` and `@fontsource-variable/urbanist`, with copyright and SIL Open Font Licenses included in the packages. `src/main.tsx` imports the full Google Sans variable face (including the grade axis) and the Urbanist normal variable face; `src/fonts.css` defines body/heading font tokens. The bundled fonts work without runtime font CDN requests. Follow-ups: [GitHub #7](https://github.com/lingsongc/moddue/issues/7) and [GitHub #6](https://github.com/lingsongc/moddue/issues/6).

Load bundled typefaces and the shared theme before mounting the browser app. Original sources: [Google Sans](https://github.com/google/fonts/tree/main/ofl/googlesans), [Urbanist](https://github.com/google/fonts/tree/main/ofl/urbanist). Field-label casing/grade/size is specified once in [ADL-019](#adl-019).

<a id="adl-018"></a>
<a id="adl-023"></a>

## ADL-018: Buttons — confirmed style

**Status:** Accepted button specification; confirmed 19 November 2026.

**Source:** docs/DESIGN.md. Consolidated sources: src/components/Button/Button.module.css.

Use `src/components/Button/Button.tsx`, built on React Aria Components. Five treatments share the same interaction and layout: primary (filled), secondary (tonal), text, icon only (rounded-square filled), and outline. The default colour is the theme accent ([ADL-014](#adl-014)); custom colour/foreground and dimensions are supported. Component styles use colocated CSS Modules (`Button.module.css`) with local class names and CSS custom properties. Font declarations, shared tokens and document defaults remain global CSS.

The user confirmed these button defaults on 19 November 2026. This does not finalise the product-wide type/spacing scale:

| Property | Default |
|---|---|
| Minimum height / icon-only side | 40px |
| Horizontal padding | 20px; icon-only buttons use 0 |
| Vertical padding at the default height | 7.5px, plus 2px border per side |
| Corners | Standard rounded corners, height × 3/8 (15px at 40px height) |
| Icon-only corners | Height × 3/8, matching all other button variants |
| Label | Google Sans 600, 14px, 21px line height |
| Icon size / stroke / gap | 16px / 2px / 8px |
| Outline | 2px solid button colour |
| Other borders | 2px transparent, for consistent sizing |
| Tonal background | 10% button colour mixed with 90% surface |
| Hover / pressed overlay | 8% / 14% foreground |
| Keyboard focus | 2px button-colour ring, 3px offset |
| Disabled | 38% opacity; activation disabled |
| Shadow / motion | None |

User-defined layout rule: accept an icon at the left or right; centre the label against the whole button whenever space permits. Natural width grows with the label and reserves a matching icon slot on each side. At constrained widths, the empty slot collapses first, then the single-line label truncates with an ellipsis. The full label remains the accessible name. Minimum useful width accommodates horizontal padding, borders, one icon and its gap. No icon is duplicated or exposed to assistive technology as label content. Icon-only buttons require aria-label or aria-labelledby.

Consumer API: Button exports its types and accepts variant primary/secondary/text/icon/outline, color, onColor, height, width, padding (horizontal), fontSize, iconSize and iconPosition left/right. Numeric dimensions are pixels; strings accept CSS lengths. Icon-only width follows height. Use React Aria onPress and isDisabled.

Custom light fills may need an explicit dark `onColor` to maintain contrast.

The visible 40px height and 3/8 radius are independent of the expanded app hit area required by [ADL-007](#adl-007). Every button variant, including icon-only and dialog Close, uses this height-derived radius; circular buttons are superseded.

### Icon pack and personalised assets

**Accepted 2 December 2026:** Keyline is the main icon pack, using `@keyline-icons/react` 3.3.0. The [official React integration](https://keylineicons.com/install) documents the pack; the application continues to use React Aria directly, without introducing shadcn/ui.

Render icons through `src/components/Icon.tsx`. Its defaults are 16px and `strokeWidth={2}`. Override `size` or `strokeWidth` as needed. Button `iconSize` still controls its icon slot (20px in the sidebar); mobile navigation uses 24px and field icons use 20px. Button icons remain optional and support left/right placement.

```tsx
import { Plus } from '@keyline-icons/react';
import { Icon } from './components/Icon';
import { Button } from './components/Button/Button';

<Button icon={<Icon icon={Plus} />}>Add task</Button>
<Icon icon="calendar" size={20} aria-hidden="true" />
<Icon icon="home" filled size={20} aria-hidden="true" />
```

Personalised SVGs take precedence wherever the following icons are used. Pass their string key to `Icon`; `filled` selects the corresponding `-fill.svg` asset.

| Usage | Icon key | Outlined asset | Filled asset |
|---|---|---|---|
| Home | `home` | `public/icons/home.svg` | `public/icons/home-fill.svg` |
| Calendar / date picker | `calendar` | `public/icons/calendar.svg` | `public/icons/calendar-fill.svg` |
| Notes | `notebook` | `public/icons/notebook.svg` | `public/icons/notebook-fill.svg` |
| More apps | `grid-squares` | `public/icons/grid-squares.svg` | `public/icons/grid-squares-fill.svg` |

The active sidebar Home icon uses its filled variant; other current navigation icons and the date-picker trigger use outlined assets. Other controls use Keyline's default stroke entry point, including Plus, X, ChevronDown/Left/Right, Check, Clock, PanelLeftOpen/Close, MoreHorizontal and status icons.

Custom SVGs remain unchanged in `public/icons`. Alpha masks make their baked-in black follow `currentColor`, preserving the authored shapes in light/dark themes and interaction states. Asset URLs respect Vite's base path. `strokeWidth` changes Keyline strokes; it does not rewrite the custom artwork. Keep decorative icons hidden from assistive technology and give icon-only controls an accessible name.

<a id="adl-019"></a>
<a id="adl-026"></a>
<a id="adl-027"></a>
<a id="adl-028"></a>
<a id="adl-029"></a>
<a id="adl-030"></a>

## ADL-019: Form fields — current specification

**Status:** Accepted field specification; multiline dimensions remain the documented provisional review values.

**Source:** docs/DESIGN.md. Consolidated sources: src/components/Fields/DatePicker.tsx; src/components/Fields/Fields.module.css; src/components/Fields/TextField.tsx; src/components/Fields/TimePicker.tsx; src/components/Fields/useFieldPopoverStyle.ts.

Reusable components live in `src/components/Fields`: `TextField.tsx`, `Selector.tsx`, `DatePicker.tsx` and `TimePicker.tsx`. They use React Aria Components directly, shared CSS Module styles and Keyline icons, with the personalised calendar SVG.

| Property | Default / rule |
|---|---|
| Single-line control height | 52px |
| Content font | Google Sans, 16px |
| Corners | Height × 3/8: 19.5px at 52px height |
| Content left inset | 16px padding inside the 2px border: 18px from the outer edge |
| Label | Title Case, 12px, 16px line height, grade 100 (`'GRAD' 100`) |
| Label alignment | 14px left margin + 4px padding: text aligns with the content |
| Border | 2px solid #94A3B8 |
| Hover border | #475569, 2px |
| Focus border | Current accent, 2px, without an additional field outline |
| Invalid border / error text | #B42318 |
| Field and calendar-navigation icons | Keyline/custom calendar, 20×20px, 2px strokes |
| Picker / clear icon buttons inside fields | Square: max(48px, field height − 4px), with no padding |
| Supporting text | 12px, 18px line height; minimum 18px only while text is displayed |

Floating labels straddle the outline. Their upper half matches the surrounding container and their lower half matches the field fill, so there is no rectangular surface-coloured patch above the border. Fields on a non-page surface can inherit `--field-surrounding` from that container; the default surrounding colour is the page background. Preserve the border cutout and the existing field fill in both themes.

Field dimensions are independent of button dimensions. At 52px field height, picker icon buttons are 48×48; at 64px they are 60×60. Hover corners follow the field radius and are clipped by the control. Nested icon buttons rely on the field focus border; standalone popup controls retain their own keyboard focus indicators.

### Required fields and supporting messages

All four components default to `isRequired={true}`. Parents can set `isRequired={false}` to display “(Optional)” beside the label, with corresponding native/ARIA semantics. Parents supply `description` for help and `isInvalid` / `errorMessage` (or React Aria validation) for errors. Errors replace help visually; long messages wrap. Empty supporting areas collapse completely, including their layout gap. Messages stay associated with the field through React Aria slots.

### Popovers

- Every selector, calendar and time popup uses 8px padding and a 2px #E2E8F0 border.
- Outer radius matches the originating field: 19.5px by default. Inner item radius is `max(0px, outer radius − padding)`: 11.5px by default.
- All popup text follows the field content font size, including selector options, calendar heading/weekdays/dates and time headings/digits/colon. `useFieldPopoverStyle` forwards font size and radius through the body portal and keeps them in sync with the field.
- Selector cards match trigger width. Date/time cards use their content width and are constrained to the viewport. The date popup aligns to the right of its field (`bottom end`), with viewport collision handling.
- Selector rows and calendar cells have 4px gaps. Selected options use the current accent with white text; hover/focus uses the accent-derived tonal surface. Keyboard focus remains visible.
- Selector chevrons rotate 180 degrees while open. Popovers support Escape, outside dismissal and focus return. Enter confirms picker selections; Enter on a time wheel closes the popup.

### Date picker

The editable field has keyboard date segments and an optional clear action. The calendar has a 360px grid: seven 48px day targets with six 4px gaps, plus popup padding, borders and scrollbar gutter. Narrow viewports can scroll inside the popup to preserve day targets without page overflow. Calendar navigation icons use the shared 20px icon size.

Today's date has a 2px inset primary marker. Keyboard focus uses one aria-hidden 2px moving frame following the focused cell. It slides over 140ms with `cubic-bezier(.16, 1, .3, 1)` and follows day/month/year navigation. React Aria owns navigation, selection and announcements.

### Time picker

The field uses 24-hour keyboard segments with minute precision. Its popup has two looping wheels inside `TimePicker.tsx`, separated by a colon. Each wheel is 88px wide, the colon column is 12px, and column gaps are 8px. Five 48px rows are visible with the centre row selected. The selected band is tonal, without a border or shadow; selected digits use primary.

Hour and Minute headings are horizontally and vertically centred in 30px minimum-height rows and use Google Sans grade 100. Their font size follows the field content size.

Each mouse/trackpad wheel event advances one digit, independently of pixel delta. Touch scrolling uses snapping and updates the selected value as the centred row changes; settling only recentres the repeated rows, so dismissing the popup cannot discard the latest selection. Pointer selection, Arrow Up/Down, Page Up/Down, Home and End are supported. Hours wrap 23 ↔ 00 and minutes 59 ↔ 00 independently. Stepping animates over 160ms with an ease-out curve; repeated cycles and recentering support continuous looping. Keyboard focus on a wheel has a distinct 2px indicator.

All motion honours reduced-motion preferences.

Date/time values use React Aria types and @internationalized/date 3.12.4 (Apache-2.0). These UI values do not by themselves establish timezone/instant persistence.

### Additional field implementation constraints

- Multiline field: initially three rows, vertically resizable up to eight rows with scrolling; radius remains tied to the single-line field height. The resize cue is a concentric quarter-circle inset 4px from the bottom/right (half the earlier 8px gap). Its radius is outer field radius minus 4px: 15.5px at default field height. Arc and field outline share default/hover/focus/invalid colours. Native resizing remains enabled.

The native resize cue is pointer-transparent; hide the stock Chromium grip with ::-webkit-resizer rather than disable native resizing. Cross-engine behaviour is tracked by [GitHub #8](https://github.com/lingsongc/moddue/issues/8). React Aria owns field selection/validation and calendar announcements. Invalid styling follows hover/focus at equal specificity so invalid wins. A controlled or uncontrolled DatePicker can clear when permitted by its props; its moving focus frame follows the focused calendar cell.

Popovers portal to the body outside field CSS inheritance. Forward radius and font size explicitly; update font size even when a fixed-height field does not resize. Native textarea bounds use the field's single-line height, independently from button dimensions.

Time wheels commit discrete selection **before animation**, save touch selection immediately and keep visual recentering separate. Repeated cycles permit crossing zero in either direction; rebase native scrolling before the physical ends. Ignore scroll events from an invisible cycle reset. A new interaction cancels pending visual scrolling, and recentering never changes the logical selected time. The wrapping helper maps repeated-cycle rows to hour/minute values.

<a id="adl-020"></a>
<a id="adl-021"></a>
<a id="adl-022"></a>

## ADL-020: v1 storage representation and domain invariants

**Status:** Accepted v1 record contracts and domain invariants; omitted infrastructure remains open.

**Source:** docs/schemas/README.md. Consolidated sources: docs/schemas/*.schema.json description and $comment annotations; docs/diagrams/*.md.

- AppData uses `schemaVersion: 1` and `id`; child records also carry `appDataId`. Optional values are explicit `null`; empty lists use `[]`. Every AppData collection is required, including its single general notebook.
- `appDataId` refers to the enclosing `AppData.id`: the complete local/account data collection across all handbooks, not a handbook or Google account ID. See the [AppData overview](diagrams/app-data.md).
- `Handbook` encapsulates one semester. Modules use `handbookId`; module notes inherit handbook scope through their notebook/module. Switching handbooks changes the view and preserves older notes. A future all-notes view can query across handbooks. The general notebook remains outside handbook filtering.
- Relationships use IDs. `Timetable.slotIds` represents its list of separately stored slots. Resolved query results are not stored.
- Register all schemas locally by `$id`; `modulo.example` identifiers are not download endpoints. Enable `date`/`date-time` format checking; [format checking is not enabled by default in every validator](https://json-schema.org/understanding-json-schema/reference/string#format).

### Storage rules

AppData groups current canonical records in flat typed collections; the individual schemas describe each record. Module tasks and the general inbox share `tasks`; module and general notebooks share `notebooks`. Grouping is resolved through IDs rather than duplicate nested records. The aggregate does not select database indexes or Drive publication units, and excludes separate body/binary content and sync/recovery history. Version 1 is the starting contract for the discussed classes; evolve it through explicit migrations before changing persisted meanings.

#### Cross-record validation

- Every child record must have `appDataId === AppData.id`. Reject duplicate record IDs, including different objects with the same ID; JSON `uniqueItems` alone only rejects identical items. Resolve IDs within the same dataset. IDs must be opaque, generated offline and globally unique; module codes/names are editable labels. Dataset/account association is managed outside these records.
- Each module belongs to one handbook (one semester); retaking a course creates another module record.
- Each handbook has one timetable. Each slot belongs to exactly one timetable, and its module belongs to that timetable's handbook. Slot membership changes must use the validated sync protocol rather than whole-list LWW.
- `Task.moduleId: null` means intentionally unassigned. A non-null ID that is temporarily unresolved is a different state; partial sync must not silently clear it.
- Each module has one notebook; each dataset has one general notebook (`moduleId: null`). Folder parents and note folders belong to the same notebook. Reject folder cycles. Each note owns one distinct note document.
- Each attachment has at least one local version, which may still await upload. Verify byte size and SHA-256 hash against actual bytes. Versions are immutable. Explicitly re-importing an annotated PDF creates another version.
- Content-link endpoints must exist in the dataset (or remain visibly unresolved during partial sync). Reject self-links and duplicate directed endpoint pairs. Links confer no ownership or cascading deletion.

#### Dates and timetable patterns

- Validate real dates, timezones and ordered date ranges. Do not impose one institution's calendar rules globally. Semester dates/context may remain unknown during manual setup.
- A deadline is one atomic value. Resolve omitted input time to `23:59` before persistence; stored times always have minute precision. Confirm that entered date/time in the originating IANA timezone matches the UTC instant. Timezones are IANA identifiers checked against a timezone database; timestamps are UTC. Resolve ambiguous/nonexistent local times explicitly. Render in the viewer’s current timezone; a display-timezone change does not edit the deadline.
- Slots store local times and all seven weekdays. On 1 December 2026 the user confirmed that the timetable must not impose weekday, daytime or institution-specific date/time restrictions: weekends and night hours are supported. Validate real dates/times and calculate dated occurrences with the academic calendar. Do not gate timetable support on a separate overnight product decision; the precise representation of an occurrence crossing midnight must be handled explicitly during implementation under [GitHub #5](https://github.com/lingsongc/moddue/issues/5), rather than inferred silently from an end time earlier than its start.
- Week patterns support all, odd, even or explicit positive teaching-week numbers. `weekPattern: null` preserves an unknown pattern requiring review; it does not silently mean all weeks. Validate week numbers against the relevant calendar.
- A date exception cancels a class or overrides its time/location on that date. Overrides may explicitly schedule a class during a break. Require at most one exception per slot/date and validate any replacement time range. A location-only override keeps the ordinary times.
- Task/class starting labels and per-education-level subset direction are selected in [ADL-004](#adl-004); the lists remain extensible. Internal identifiers, exact subset mappings and colour vocabulary/token choices remain open. Missing source venue/type/group details remain `null`.

#### Content, sync and compatibility

- Note-document and attachment-version `contentRef` values identify separately persisted content. They are not inline base64, device paths or provider-specific IDs. Local and remote locator mappings are separate infrastructure data.
- Note-document schemas currently validate the descriptor only. Editor/CRDT body encoding, updates and recovery history require the dedicated contracts tracked by [GitHub #3](https://github.com/lingsongc/moddue/issues/3). Note merging follows [ADL-003](#adl-003).
- Sync operations, field edit ordering, conflicts, tombstones, reset generations, checkpoints, parsing drafts, academic-calendar records and device caches are outside these initial schemas. Their absence does not remove the agreed reliability requirements; define them before implementing those behaviours.
- AppData alone is not a complete backup: an export/restore package must additionally account for referenced content and its own versioned manifest.
- Atomic record/outbound saves, conflict alternatives, note-text merge and delete/edit recovery follow [ADL-003](#adl-003).
- Schemas reject unknown properties and versions. Preserve unsupported incoming payloads separately and request a compatible app version; never strip fields and overwrite newer data.
- Schema validation does not fill defaults, verify references or persist edits. These checks belong at explicit domain/storage boundaries.

### Record roles and derived views

Modules have stable identities and contextual tasks, timetable, notes and files. Tasks are completable work with an optional module/deadline; the deadline calendar derives from them. Unassigned tasks appear in the general inbox. The current Task record stores completed:boolean; an enum is proposed, pending confirmation and a migration contract in [ADL-015](#adl-015).

Notebook folders support roots and nesting; Note.folderId:null places a note at the notebook root. NoteDocument is metadata for separately persisted mergeable editor/CRDT content, not another plain-text body or Drive URL. Attachments are reusable logical file identities; their immutable versions hold content references. Device availability and upload progress are separate from canonical records.

ContentLink source/target are typed references ({ type, id }) to modules, tasks, notes or attachments. Fixed ownership references such as moduleId stay direct ID fields; linking does not duplicate file bytes. Dataset/account association, credentials and device preferences are outside AppData.

Shared queries assemble ID-linked records for UI, for example TaskDetails containing a TaskRecord and resolved optional ModuleRecord. Such read models/object graphs are neither stored nor synced automatically. Query refresh/subscription APIs remain open under [GitHub #11](https://github.com/lingsongc/moddue/issues/11). Selecting a handbook is a preference; its local/sync scope is not selected by the diagram, and the general notebook stays outside handbook filtering.

### Diagram interpretation

Association diagrams show domain relationships rather than object pointers/database fields; the record/query diagram illustrates storage IDs. All fields are partial. 0..1 means optional; 0..* means any number. Composition denotes ownership, not immediate physical deletion of recovery data. AppData is a collection model, not a requirement to load/upload everything on each edit, an atomic Drive upload unit or a complete portable backup. Future study/GPA/application features and sync infrastructure are omitted.

<a id="adl-042"></a>
<a id="adl-043"></a>
<a id="adl-044"></a>
<a id="adl-045"></a>
<a id="adl-046"></a>
<a id="adl-047"></a>

## ADL-042: Drive feasibility probe boundaries

**Status:** Prototype only; no production auth, credential-storage or sync selection.

**Source:** spikes/drive/auth.tsx. Consolidated sources: spikes/drive/drive.ts; spikes/drive/main.tsx; spikes/drive/nativeAuth.ts; spikes/drive/sync-android.mjs; spikes/drive/vite.config.ts.

- A random, same-origin channel bridges the isolated page without tokens in URLs or storage.

- Disposable REST probe, deliberately separate from application repositories and sync rules.
- Recheck ownership immediately before permanent deletion; hidden app-data cannot be trashed.
- Interpret only known reason codes. Never expose provider messages, metadata or raw bodies.
- Missing/non-JSON error bodies keep the generic status guidance.
- Never blindly retry a create after a timeout: the remote write may have committed.

- Switching accounts first discards the old in-memory token and account-bound actions.
- Google Play Services caches OAuth tokens separately from plugin preferences.
- A server-rejected token is cleared by the probe before one fresh authorization.
- COOP severs window.opener between isolation groups. BroadcastChannel is origin scoped.

- The plugin persists tokens in app-private preferences. Clear that cache before account selection and after copying this probe's token, rather than adopting it as storage policy.
- The plugin supplies no access-token expiry on Android. Limit this disposable session to five minutes; Google API 401 remains authoritative if it expires earlier. Production credential work is tracked in [GitHub #11](https://github.com/lingsongc/moddue/issues/11).

- The multipage browser build nests HTML; Capacitor requires an index at webDir's root.

- GIS needs popup communication. Relax headers only on the disposable auth page, leaving the test page and ordinary app cross-origin isolated for SQLite OPFS.
- Vite's HTML handler reapplies global headers, so serve this transformed entry here rather than setting headers that the later handler overwrites.

The probe is separate from application repositories and reconciliation rules. Its scoped header exception and synthetic five-minute native session are feasibility choices; production decisions remain under [GitHub #11](https://github.com/lingsongc/moddue/issues/11).

<a id="adl-049"></a>

## ADL-049: Historical SQLite review outcomes and importer removal

**Status:** Historical; reported on 21 November 2026, not verified against absent storage code.

**Source:** .kiro/specs/sqlite-storage-review-fixes/bugfix.md (ignored local review).

### Reported review outcomes

- Native driver reconciles connection registries, retrieves or creates a connection as appropriate, opens it if needed and rolls back leftover transactions before migrations.
- Successful saves notify subscribers even on exact retries; failed saves do not notify. Exact retries require matching task and pending-operation rows; conflicting or orphan rows reject.
- Unsubscribe is idempotent and cannot remove a newer channel entry. Listener failures cannot undo committed writes.
- Package engines declare Node >=24. Shared transaction/repository tests use real Node SQLite; native and worker contract tests mock only their platform boundaries.
- Failed rollback/close paths retain cleanup responsibility before later database use. Migrations preserve saved data and reject unsupported newer schemas.

### Superseded work

The review originally included a nonblocking one-time importer. The user subsequently removed that importer, its options/tests and the earlier storage prototype. Migration 2 drops the unused marker table. Do not recreate importer code from old execution metadata.

Historical execution metadata is not a current runnable checklist. Native/in-flight/low-space/upgrade acceptance is tracked by GitHub #6.

## Consolidated IDs

Merged IDs are retained for existing links and must not be reused for new decisions.

| Earlier ID | Canonical topic |
|---|---|
| ADL-021 | [ADL-020](#adl-020) |
| ADL-022 | [ADL-020](#adl-020) |
| ADL-023 | [ADL-018](#adl-018) |
| ADL-024 | [ADL-012](#adl-012) |
| ADL-025 | [ADL-012](#adl-012) |
| ADL-026 | [ADL-019](#adl-019) |
| ADL-027 | [ADL-019](#adl-019) |
| ADL-028 | [ADL-019](#adl-019) |
| ADL-029 | [ADL-019](#adl-019) |
| ADL-030 | [ADL-019](#adl-019) |
| ADL-031 | [ADL-012](#adl-012) |
| ADL-032 | [ADL-012](#adl-012) |
| ADL-033 | [ADL-016](#adl-016) |
| ADL-034 | [ADL-016](#adl-016) |
| ADL-035 | [ADL-012](#adl-012) |
| ADL-036 | [ADL-012](#adl-012) |
| ADL-037 | [ADL-011](#adl-011) |
| ADL-038 | [ADL-009](#adl-009) |
| ADL-039 | [ADL-010](#adl-010) |
| ADL-040 | [ADL-017](#adl-017) |
| ADL-041 | [ADL-014](#adl-014) |
| ADL-043 | [ADL-042](#adl-042) |
| ADL-044 | [ADL-042](#adl-042) |
| ADL-045 | [ADL-042](#adl-042) |
| ADL-046 | [ADL-042](#adl-042) |
| ADL-047 | [ADL-042](#adl-042) |
| ADL-048 | [ADL-009](#adl-009) |

## Follow-up issues

- [Persist task drafts through the shared local storage boundary](https://github.com/lingsongc/moddue/issues/1)
- [Validate the Drive sync and reset protocol before feature expansion](https://github.com/lingsongc/moddue/issues/2)
- [Define note content, source-mode merging and recovery contracts](https://github.com/lingsongc/moddue/issues/3)
- [Implement cross-record validation for the v1 storage contracts](https://github.com/lingsongc/moddue/issues/4)
- [Settle academic-calendar and timetable edge cases](https://github.com/lingsongc/moddue/issues/5)
- [Complete native and assistive-technology acceptance checks](https://github.com/lingsongc/moddue/issues/6)
- [Resolve remaining component and product visual choices](https://github.com/lingsongc/moddue/issues/7)
- [Verify multiline resize affordances across browser engines](https://github.com/lingsongc/moddue/issues/8)
- [Define attachment export, restore and offline-content contracts](https://github.com/lingsongc/moddue/issues/9)
- [Plan deferred student-workspace features without expanding core scope](https://github.com/lingsongc/moddue/issues/10)
- [Choose production parsing, hosting and Google credential integrations](https://github.com/lingsongc/moddue/issues/11)
