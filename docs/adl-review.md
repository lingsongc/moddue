# ADL consistency and preservation review — 1 December 2026

This report describes the preservation review before the user's subsequent decisions on list items 1–17. The current ADL incorporates those later decisions, including the calendar page/return flow, preferred drawer presentation, starting type vocabularies, unrestricted timetable hours and confirmed shell dimensions. Earlier unresolved findings below are historical where those decisions now supersede them.

## Duplicate decisions

Reduced 49 entries to 22 canonical topics. Merged 27 schema/comment/diagram/prototype entries into their owning topics; retained all 49 old anchors and a replacement table. Removed repeated geometry, font, Home, storage and sync statements. The original [comment audit](comment-audit.md) remains an inventory of removed comments, not a competing decision log.

## Contradictory or ambiguous decisions

| Topic | Resolution / boundary |
|---|---|
| Deadline time optional versus form Time required | ADL-020 accepts omitted input and defaults it before storage. ADL-011 pre-fills time and validates a nonempty field while the deadline is enabled. Neither makes the deadline mandatory. |
| Switch background rail versus secondary off fill; “before implementation” | Confirmed rail/shape direction and implemented provisional review fill are distinguished in ADL-016. Final colours/radii remain open in issue #7; draft code is not final approval. |
| Calendar Add task page versus desktop dialog | ADL-015 preserves the calendar-specific date-prefill/page direction but does not invent an override; interaction with ADL-010 remains open in issue #7. |
| All progress uses accent versus progress/completion semantic palette | ADL-014 records the current shared ProgressBar accent and separate semantic palette. Product mapping remains open in issue #7. |
| In progress task UX versus completed:boolean schema | ADL-015/020 distinguish future board behaviour from the v1 storage contract. No unselected richer status schema is implied. |
| Generic Close button versus Add task omits Close | ADL-012 is the shared default; ADL-010 is the explicit feature exception. |
| No active mobile destination versus current desktop Home | ADL-009 and ADL-010 describe different platform controls. |
| Editor unselected versus Tiptap/Yjs chosen | ADL-001 records the selection; ADL-020 leaves body/update/history/transport contracts open. |
| Fixed primary/light accent versus swapped theme accent | ADL-014 is authoritative; earlier light-accent and fixed-brand instructions are superseded. |
| Shared UI versus different web/mobile shells | ADL-010 restores the explicit composition decision without duplicating the domain or component foundation. |

## Decision preservation

Baseline: tracked source/documentation at Git HEAD **9867f67**, the pre-review 49-entry ADL, the complete first-pass comment inventory, and the original contributor guide supplied in this chat. The Git baseline predates the uncommitted cleanup, so it permits direct review of removed tracked text. Numeric match checks alone do not establish semantic coverage; the source topics below were also read and reconciled.

| Original source/topic | Canonical entries | Disposition |
|---|---|---|
| README.md — Development/Components/Validation | [ADL-001](ADL.md#adl-001), [ADL-007](ADL.md#adl-007), [ADL-017](ADL.md#adl-017), [ADL-018](ADL.md#adl-018), [ADL-019](ADL.md#adl-019) | Preserved Node 24/npm, API/units/icon accessibility, bundled fonts, interaction/target checks; restored minimum useful button width. Obsolete tick/preview claims are classified under ADL-009/011. |
| DESIGN.md — Bottom navigation / Add task / Web and mobile layouts | [ADL-009](ADL.md#adl-009), [ADL-010](ADL.md#adl-010), [ADL-011](ADL.md#adl-011), [ADL-014](ADL.md#adl-014) | Preserved geometry, latest actions, form requirements and theme. Restored explicit independent web/mobile composition direction, Guided rationale and lazy loading. |
| DESIGN.md — Component review batch | [ADL-012](ADL.md#adl-012), [ADL-016](ADL.md#adl-016), [ADL-019](ADL.md#adl-019) | Every component dimension, state, ownership and provisional qualifier retained. Selection/multiline details moved to their own topics. |
| DESIGN.md — Naming / Shapes | [ADL-010](ADL.md#adl-010), [ADL-012](ADL.md#adl-012), [ADL-013](ADL.md#adl-013), [ADL-015](ADL.md#adl-015), [ADL-018](ADL.md#adl-018), [ADL-019](ADL.md#adl-019) | Home/ownership/no nested cards; calendar/task gestures; spinner and radius rules retained once. Calendar transition remains unresolved. |
| DESIGN.md — Colours / Typography | [ADL-014](ADL.md#adl-014), [ADL-017](ADL.md#adl-017) | All palette rows, families, weights, grade and bundling retained. Semantic-progress wording is explicitly unresolved. |
| DESIGN.md — Buttons | [ADL-007](ADL.md#adl-007), [ADL-018](ADL.md#adl-018) | All 14 property-table rows plus width, icon, truncation, touch, custom colour and override behaviour retained. |
| DESIGN.md — Form fields / Required / Popovers / Date picker / Time picker | [ADL-019](ADL.md#adl-019) | All field-table rows, popup geometry, animation/easing, keyboard/touch/looping and portal behaviour retained. |
| DESIGN.md — Preview and scope | [ADL-001](ADL.md#adl-001), [ADL-011](ADL.md#adl-011), [ADL-019](ADL.md#adl-019) | Restored superseded slider bounds, optional fields, Other module, blur validation and clear/date-default interactions as historical preview behaviour. Dependency selection retained; old reports are not current acceptance. |
| DESIGN.md — historical verification paragraphs | [ADL-010](ADL.md#adl-010), [ADL-016](ADL.md#adl-016), [ADL-019](ADL.md#adl-019) | Restored design-bearing facts hidden in evidence: orientation/wrapping, native resize/vendor grip, nested Escape/focus. Old bundle numbers, measurement sessions and successful test claims remain historical audit evidence, not decisions. |
| plan/bottom-navigation.md — selected design / form refinements | [ADL-009](ADL.md#adl-009), [ADL-010](ADL.md#adl-010), [ADL-011](ADL.md#adl-011), [ADL-014](ADL.md#adl-014) | Latest refinements win; prior tick, Organise, optional Module/Time, timezone display and 360px trial explicitly superseded. Stash/branch narration is operational history. |
| plan/desktop-navigation.md — Design / refinements / evidence | [ADL-010](ADL.md#adl-010), [ADL-011](ADL.md#adl-011), [ADL-012](ADL.md#adl-012) | Fixed icons/rows, 240/72 widths, 768 breakpoint, tooltips, modal exception, controlled draft and focus preserved. |
| schemas/README.md — representation / cross-record validation | [ADL-020](ADL.md#adl-020) | Every bullet retained or linked to the canonical sync contract. Added unique semantics formerly present only in annotations/diagrams. |
| schemas/README.md — dates / timetable / content / compatibility | [ADL-003](ADL.md#adl-003), [ADL-020](ADL.md#adl-020) | Default/atomic timezone value, all weeks/exceptions, provider-neutral refs, newer data preservation and export/manifest boundaries retained. |
| diagrams/*.md — prose and legend | [ADL-020](ADL.md#adl-020) | All record roles, typed links, root folders, handbook preference/filtering, derived queries and cardinality/ownership legend preserved. Mermaid is unchanged. |
| Original local AGENTS.md — technology / product / sync / domain / architecture / UI / security | [ADL-001](ADL.md#adl-001), [ADL-002](ADL.md#adl-002), [ADL-003](ADL.md#adl-003), [ADL-004](ADL.md#adl-004), [ADL-005](ADL.md#adl-005), [ADL-006](ADL.md#adl-006), [ADL-007](ADL.md#adl-007), [ADL-008](ADL.md#adl-008), [ADL-009](ADL.md#adl-009), [ADL-013](ADL.md#adl-013), [ADL-017](ADL.md#adl-017), [ADL-018](ADL.md#adl-018), [ADL-019](ADL.md#adl-019), [ADL-020](ADL.md#adl-020) | Compared against the original guide supplied in this chat plus its first-pass ADL copy. Restored explicit iOS/Windows design-only scope, Android/output paths and unresolved hosting/editor integration boundaries. Contributor workflow remains in AGENTS.md. |
| Ignored Drive/navigation comments and historical SQLite review | [ADL-009](ADL.md#adl-009), [ADL-042](ADL.md#adl-042), [ADL-049](ADL.md#adl-049) | Compared with first-pass comment inventory and historical ADL entries. Preserved all probe limitations and SQLite outcomes as prototype/historical, not current product acceptance. Original ignored prose is no longer independently recoverable from Git. |

### Schema annotations

All 20 original description/$comment annotations were checked against ADL-020 and ADL-003. These rows retain exact source pointers without duplicating the full decision text.

| Original pointer | Preserved meaning |
|---|---|
| `docs/schemas/content-link.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/slot.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/note-folder.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/note-document.schema.json#/description` | Separate mergeable body; selected editor versus open content contract |
| `docs/schemas/notebook.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/task.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/task.schema.json#/properties/category/description` | Record/value semantics and invariants |
| `docs/schemas/attachment-version.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/app-data.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/app-data.schema.json#/$comment` | Record/value semantics and invariants |
| `docs/schemas/app-data.schema.json#/properties/notebooks/description` | Record/value semantics and invariants |
| `docs/schemas/note.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/handbook.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/deadline.schema.json#/description` | Atomic/default/timezone contract |
| `docs/schemas/timetable.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/attachment.schema.json#/description` | Record/value semantics and invariants |
| `docs/schemas/common.schema.json#/$defs/id/description` | Record/value semantics and invariants |
| `docs/schemas/common.schema.json#/$defs/instant/description` | Record/value semantics and invariants |
| `docs/schemas/common.schema.json#/$defs/timezone/description` | Record/value semantics and invariants |
| `docs/schemas/module.schema.json#/description` | Record/value semantics and invariants |

### Removed source comments

All 89 inventoried comment lines/blocks were reviewed. File/function summaries that only restate names are redundant narration; their removal is not a product decision. Substantive geometry, defaults, ownership, accessibility, portals, wheel ordering, failure handling and probe restrictions map below. The original inventory retains the exact removed text, including split continuation lines.

| Comment owner | Canonical entry |
|---|---|
| ActionMenu | [ADL-012](ADL.md#adl-012) |
| Button | [ADL-018](ADL.md#adl-018) |
| Checkbox | [ADL-016](ADL.md#adl-016) |
| Dialog | [ADL-012](ADL.md#adl-012) |
| DatePicker | [ADL-019](ADL.md#adl-019) |
| Fields.module | [ADL-019](ADL.md#adl-019) |
| TextField | [ADL-019](ADL.md#adl-019) |
| TimePicker | [ADL-019](ADL.md#adl-019) |
| useFieldPopoverStyle | [ADL-019](ADL.md#adl-019) |
| Icon | [ADL-018](ADL.md#adl-018) |
| InlineNotice | [ADL-012](ADL.md#adl-012) |
| ProgressBar | [ADL-012](ADL.md#adl-012) |
| Spinner | [ADL-012](ADL.md#adl-012) |
| Loading.module | [ADL-012](ADL.md#adl-012) |
| RadioGroup | [ADL-016](ADL.md#adl-016) |
| StatusBadge | [ADL-012](ADL.md#adl-012) |
| Switch | [ADL-016](ADL.md#adl-016) |
| Tabs | [ADL-012](ADL.md#adl-012) |
| AddTaskPage | [ADL-011](ADL.md#adl-011) |
| BottomNavigation | [ADL-009](ADL.md#adl-009) |
| SidebarNavigation | [ADL-010](ADL.md#adl-010) |
| src/main | [ADL-017](ADL.md#adl-017) |
| src/theme | [ADL-014](ADL.md#adl-014) |
| spikes/drive | [ADL-042](ADL.md#adl-042) |
| spikes/navigation | [ADL-009](ADL.md#adl-009) |

### Omissions recovered in this review

- Explicit substantially different web/mobile page/shell composition; shared domain/components do not approve a stretched phone layout.
- Node 24 LTS/npm in the technology record, Android generated/output paths, iOS/Windows design-only scope, and unresolved hosting/Yjs/source-mode boundaries.
- Minimum useful button width, explicit aria-label/aria-labelledby options, original bundled-font source links and load-before-mount ordering.
- Superseded preview slider/Other-module/blur/clear behaviours, original reference links, 360px trial and Guided selection rationale, classified as historical rather than current requirements.
- Lazy-loaded form, native form association, horizontal RadioGroup orientation/wrapping, native textarea/vendor resize affordance and nested popup Escape/focus behaviour formerly embedded in validation prose.
- Note.folderId:null root semantics, device-only attachment availability/upload state, offline-generated opaque IDs and dataset-external credentials/preferences while merging schema/diagram entries.

All identified decisions from the available sources now have a canonical location, an explicit superseded disposition, or an unresolved boundary. This is not a claim to recover content from absent historical planning files or independently reconstruct ignored files already overwritten during the first cleanup.

## Verification

- Verified 22 canonical entries, all 49 original ID anchors and 194 local documentation links/anchors.
- Compared all 44 original palette/button/field table rows (including headers) verbatim with the revised ADL; all remain present.
- Checked all 20 original schema annotation pointers and all 68 removed tracked comment lines against their preservation inventories; the full tracked/ignored inventory contains 89 lines/blocks.
- Ran 24 explicit preservation checks for recovered details and critical sync/domain constraints, alongside the source-topic review above.
- Confirmed 42 tracked source files are unchanged from HEAD apart from the first cleanup's comments/whitespace; all 15 schema validation contracts and four Mermaid definitions are unchanged.
- `git diff --check` passed and AGENTS.md remains ignored.

No product code changed in this review. Build/browser/native checks were not rerun for these documentation edits; the earlier build result remains in the original audit, not a new acceptance claim.
