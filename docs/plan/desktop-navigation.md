# Desktop navigation and Add task

27 November 2026. User approved implementation in the existing UI checkout.

## Design

Desktop uses an expanded/compressed sidebar. Expanded: Moddue wordmark and collapse button share a row; Add task follows, then navigation. Compressed: wordmark becomes M, expand button moves below it, and Add task becomes a plus. Navigation and Add task icons retain their horizontal coordinates. Navigation defaults to transparent with filled hover/active backgrounds. Compressed controls have right-side tooltips on hover and keyboard focus.

Feedback refinement, 27 November: reserve the compressed header's second row in both states so Add task and navigation also retain their vertical coordinates. Navigation rows have 48px pitch (40px visible buttons, 8px between them, with reserved 48px hit areas). Active navigation uses tonal background and accent foreground; Add task retains its filled accent treatment. Sidebar buttons use the existing `iconSize={20}` override, 1.25× the shared 16px default, with 2px strokes. The sidebar toggle uses the icon-button layout to centre its icon vertically.

Add task opens the shared modal dialog on desktop and remains a dedicated page on mobile. Both reuse the existing form, validation and draft-only notice. Other destinations remain unavailable in this UI increment. No persistence, dependency installation, commits or sync changes.

Dialog action refinement: keep Cancel beside Add task in the footer and omit the header Close button. Escape/backdrop dismissal remains available. The shared Dialog retains its Close button by default; Add task explicitly opts out.

Mobile actions (supersedes the above-navbar Cancel trial): the central navbar diamond becomes × with accessible name “Cancel task” while adding a task; it cancels rather than submitting. The form ends with a sentence-case “Add task” submit button. Home retains the central plus. Navbar geometry and destination items remain unchanged. Desktop retains its dialog footer actions.

Approach: separate sidebar and dialog components with one shared form, rather than duplicate desktop fields or stretch the mobile bar. Implementation defaults: desktop starts at 768px, sidebar widths 240px/72px, expanded initially. These dimensions may be revised after visual review.

## Implementation plan

- [x] Add sidebar using shared buttons and React Aria tooltips; fixed icon insets, accessible collapse and current Home state.
- [x] Wrap existing form with a desktop dialog; keep form state across breakpoint changes, cancel/Back dismissal and form submission association.
- [x] Adapt application shell while retaining mobile page/bar; record design decisions.
- [x] Verify desktop/compressed/narrow layouts, tooltip/focus, form validation and dismissal; run typecheck, production build and diff checks.

Review focus: icon positions, focus restoration, draft retention during resize, portal field backgrounds, unavailable navigation. No test runner or browser test framework is configured on this branch; use browser interaction checks without adding dependencies for this reversible UI increment.

Browser evidence: desktop at 1280×900 and narrow layouts at 390px/320px inspected. Home icon left edge measured 28px expanded and compressed. Keyboard focus displays the Add task tooltip. Submission shows title/date errors and focuses Title; valid draft shows the existing saving-unavailable notice. Title and deadline toggle survive resizing. A reproduced selector reset was corrected with controlled module/type values; Quiz then survived mobile-to-desktop resizing. The nested date popup renders above the modal and Escape closes it before the modal. Cancel and Escape close the modal; focus returns to Add task, including after resizing. No browser warnings/errors were captured. Real Android touch/screen-reader acceptance remains outstanding.

Refinement evidence at 1190px: toggle and icon centres both (36, 104) compressed, correcting the earlier 3px vertical offset. Add task y=140 and icon centre x=36 in both states. Home/Calendar/Notes/More apps y=188/236/284/332 in both states, correcting the previous 56px layout shift. Icons measure 20px and share x=36 centres in both states. Expanded/compressed visuals inspected; build/typecheck and diff checks pass.
