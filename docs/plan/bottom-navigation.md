# Bottom navigation — UI branch

Desktop update, 27 November: the bottom bar now applies below 768px. Wider layouts use the sidebar and Add task dialog recorded in [desktop-navigation.md](desktop-navigation.md); the mobile page and bottom-bar interaction remain in place.

Latest mobile action decision, 27 November: while adding a task, replace the former centre accept tick with × (Cancel task). Submit through the sentence-case Add task button at the bottom of the mobile form. Remove the separate above-navbar Cancel trial. Older tick/Cancel descriptions below record earlier iterations; this decision supersedes them.

26 November 2026. Branch `ui` is based directly on `main`. Android deployment, SQLite and sync work remain separate on `android-deployment-and-sync`; its uncommitted changes were preserved in the named stash `android-deployment-and-sync: preserved work before moving UI to ui`. No Android/sync commits were merged or cherry-picked.

## Selected design and implementation

- React Aria bottom bar under `src/layout/BottomNavigation/`, with Home, Calendar, Plus, Notes and More. The four destination buttons are disabled, outlined and have no active states. Only Plus opens `#/add-task`.
- Bar body: 64px plus bottom safe-area inset; top outer radii: 24px. Add task: 52px rounded square with 19.5px radius, rotated 45 degrees while the icon stays upright. Its left/right tips align with the bar's top edge.
- Cutout follows the rounded diamond with an 8px gap and 4px fillets at the two top joins. Preserve the transparent gap; the semicircle and narrower-gap experiments were rejected.
- Icons: Tabler `home`, `calendar`, `plus`, `notebook`, `apps`, 24px with 2px outline strokes. Destination labels are 11px. Plus has an accessible name and no visible label.
- Accent: `#4F46E5` in light mode; `#5C6CFF` in dark mode (latest user-requested swap, 27 November).
- App starts at Home. Plus opens the Guided Add task page and becomes an accept tick associated with its form. Cancel and browser Back return Home and discard the open draft. This branch has no SQLite dependencies or persistence integration.

## Validation

Before the branch split, desktop/390px/320px layout, light/dark accents, keyboard focus/activation, Back and draft preservation were checked in the browser. Storage tests belonged to the Android/sync checkout and do not establish acceptance on this branch. Revalidate build/typecheck and the draft-only page after the split. Android, screen readers and real keyboard/safe-area behaviour remain separate acceptance work.

## Guided Add task increment — 27 November 2026

User authorised implementation of the selected Guided layout before further visual edits. Reuse the shared TextField, Selector, Switch, DatePicker and TimePicker. Keep task data in page state; do not bring SQLite, Capacitor or sync dependencies into this branch.

- [x] Add title, Organise (optional module/type), and an optional deadline section with date, optional time and current timezone. Offer General until real modules exist; do not create sample modules as product data.
- [x] Show a submit tick in the existing diamond while on Add task. Wire it to the form using native form association. Keep one save action; retain Plus on Home and disabled destination buttons.
- [x] Replace Back with Cancel. Cancel/browser Back leave the page and discard this session's draft. Toggling the deadline off/on retains its entered values within the open form.
- [x] Validate title and enabled deadline date on submit. Keep valid drafts on the page and explicitly report that saving is unavailable, rather than claiming persistence. Reuse minute-precision optional time/default-23:59 guidance without implementing conversion or sync.
- [x] Verify pickers, switch, tick, validation, Cancel, keyboard and desktop/narrow layouts; run typecheck/build and diff checks. No rendering-test framework or implementation-mirroring tests are added for this UI increment.

Browser evidence: 390px and 320px layouts inspected; Organise stacks below 360px. Title/date errors appear from the external tick, focus moves to the first missing field, date selection and time-wheel keyboard confirmation work, type selection updates, and deadline values survive off/on. Cancel returns Home with Plus restored; reopening has an empty title. Browser Back returns Home. Dark appearance was inspected using the local harness; no runtime warnings/errors were captured there. Valid acceptance retains the draft and displays the unsaved-state message. The form loads on demand, keeping both production JavaScript chunks below the 500kB warning threshold. Typecheck/production build pass; no test script exists on this UI branch. Android keyboard/safe-area, screen readers and real text scaling remain unverified.

Integrate persistence and sync later, once the separate foundation is ready. Local preview references remain under ignored `spikes/navigation/`.

## Form and theme refinements — 27 November

- Removed the visible timezone and Organise heading.
- Module is required and defaults to General. Time is required when a deadline is enabled and starts at 23:59; there is no default-time help or optional tag on either field.
- Module/Type and Date/Time share a two-column layout, stacking at viewport widths of 420px or less.
- Removed `--primary` colour references from shared components. All accent buttons, selections, progress, picker states and focus follow the shared accent, now `#4F46E5` in light mode and `#5C6CFF` in dark mode after the subsequent user-requested swap. Tonal states derive from the accent. System appearance is the default, with explicit light/dark overrides supported.
- Web and mobile will have substantially different layouts; the shared components stay reusable. This responsive form does not settle the desktop shell or full web page design.

These refinements supersede the initial optional-module/time and timezone-display decisions above. Semantic status colours remain independent from the accent.

Verification before the accent-code swap: browser inspection at 549px showed both pairs side by side; 320px showed both stacked with no horizontal overflow. Time displayed 23:59 without an optional suffix or help text; Module displayed General without an optional suffix. The Organise heading and timezone text were absent. Both themes' switch/button/focus colours matched their accent. Source audit found no `--primary` colour token references in `src`. Typecheck and production build passed. Full independent web/mobile layouts and native acceptance remain open.
