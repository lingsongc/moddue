# Moddue Product

What Moddue does and how its workflows behave. Technical decisions are in the [ADL](ADL.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md).

## Platforms and audience

- Targets are the browser and an Android APK, sharing one codebase ([ADL-001](ADL.md#adl-001)).
- The first users are the developer and friends; public users may follow later. There is no sharing of content between users.
- University students come first, starting with NUS. Other institutions and education levels must remain possible without NUS-specific rules being imposed globally.

## Priorities

1. **Core:** sync and conflict handling, timetable parsing, tasks, the deadline calendar, per-module organisation and notes, plus the file and offline support they need.
2. **After the core release:** recurring assignments and reminders.
3. **Lower priority:** GPA, study sessions and internship tracking.
4. **Roadmap:** syllabus assessment-weight extraction, Home customisation, in-app PDF annotation, semantic search over the user's own notes, and campus shuttle-bus information.

## Accounts and offline use

- The whole app works locally without signing in. Connecting a Google account turns on Drive sync ([ADL-007](ADL.md#adl-007), [ADL-008](ADL.md#adl-008)).
- Editing never waits for the network. Sync status and conflict warnings are shown unobtrusively.
- Connecting a device that has local data to an account that already has cloud data offers three choices: merge, keep cloud, or keep local ([ADL-009](ADL.md#adl-009)).

## Academic structure

- A **handbook** is one semester. Each **module** is one course enrolment within a handbook. Retaking a course creates a new module.
- Switching handbooks changes what is shown. Older modules and notes are kept.
- Academic calendars are identified by institution, year, term and, where relevant, programme or education level. Breaks, reading/exam periods and individual exceptions are kept distinct.
- The first online academic-calendar source is break information from official NUS calendars, where feasible. Manual corrections and an offline cache are kept. A full NUSMods import is not needed.

## Tasks

- A task has a title, a module (or **General**, the inbox for unassigned tasks), a type, an optional deadline and a status.
- **Types:** the master list is Assignment, Quiz, Exam, Tutorial, Homework, Admin and Event. Each education level offers a subset, and the list may grow. The Add task form currently shows the full list.
- **Statuses:** Pending, Ongoing and Done (`pending`, `ongoing`, `done`). Ongoing can be turned off. While it is off, ongoing tasks appear under Pending and keep their stored status; turning it back on shows them under Ongoing again.
- **Deadlines:** a task may have no deadline. If a time isn't given it defaults to 23:59. Deadlines are shown in the viewer's current timezone.

### Add task

- **Entry points:**
  - On mobile, the centre navigation button opens a dedicated Add task page.
  - On desktop, Add task opens a dialog.
  - From the calendar on either layout, Add task opens a dedicated page with the selected date filled in. Submitting or cancelling returns to the calendar.
- **Fields:** Title (required), then Module (default General) and Type side by side, then an optional Deadline section. The section has a switch that is on by default; while it is on, Date and Time are required and Time starts at 23:59. The form keeps one draft across a breakpoint change between page and dialog.
- **Mobile actions:** an Add task button at the bottom of the form submits it. While the page is open, the centre navigation button becomes × ("Cancel task") and discards the draft. Browser Back also discards it, and reopening starts a fresh form.
- **Desktop actions:** the dialog footer has Cancel and Add task, and the dialog has no header Close button. Escape and backdrop click dismiss it, and focus returns to the sidebar's Add task button.
- **Validation:** an invalid submission keeps the draft and focuses the first missing field. Turning the deadline off and on again keeps its values.
- **Saving:** saving is not implemented yet. A valid submission keeps the draft and shows a notice that saving is unavailable. The form must never imply a task was saved.

### Task board

- On mobile, the full board has tap-only status tabs: Pending, Ongoing and Done, or two tabs while Ongoing is off.
- Swiping a task card right moves it forward one status, and swiping left moves it back one. Swipes stop at the ends and do not wrap. A fast swipe or enough travel commits; a short, slow swipe snaps back.
- Every status change is also available without gestures.

## Calendar

- The calendar shows deadlines, including administrative tasks. Class sessions belong in the timetable. Personal events are not in scope.
- The day view shows the date, previous/next-day controls, that day's deadlines and Add task. Opening a task replaces the day view body with its details and a Back action.

## Timetable

- Timetables come from image parsing, followed by review and correction, or from manual entry. Parsing needs internet access, and manual entry always remains available ([ADL-011](ADL.md#adl-011)).
- **Class types:** the starting list is Lab, Tutorial, Recitation, Lecture and Sectional. Each education level uses a subset.
- Odd/even weeks, explicit week lists, weekends and late-night classes are supported. A class crossing midnight is split into two slots.
- Never silently drop a class (including weekend classes) or invent missing details.
- The full timetable is reached through More apps.

## Notes

- Each module has a notebook with nested folders, and there is one general notebook. Tags and backlinks can come later.
- The editor supports visual editing and optional raw Markdown, including tables, code blocks, equations, images and checklists. Formatting is limited to what survives the Markdown round trip; advanced table formatting is left out at first ([ADL-010](ADL.md#adl-010)).
- Notes edited on several devices merge automatically, with recovery history.

## Files

- File contents download on demand. Individual files or whole modules can be pinned for offline use.
- PDFs are annotated in an external app and re-imported as a new version. Saving back from every external editor is not promised.

## Navigation

- **Mobile (below 768px):** a bottom bar with Home, Calendar, a centre Add task action, Notes and More. The four destinations are disabled until their pages exist.
- **Desktop (768px and wider):** a sidebar with Add task followed by Home, Calendar, Notes and More apps. It can be expanded or compressed, and starts expanded. Home is current; the other destinations are not available yet.
- **More apps:** lists every internal feature, whether or not it has a fixed navigation slot.
- **Layouts:** web and mobile page layouts differ substantially while sharing components and domain behaviour. A stretched phone layout is not the web design.
- The app opens on Home.

## Home

- Home is the landing page, navigation label and page title. It shows HomeWidgets: unboxed sections with a tool title, a button that opens that feature, and content.
- **Default widget order:** Study statistics, Timetable, Quick links, Tasks, Modules. Study statistics content is not yet specified and does not add a study-tracking feature.
- Widgets and items will be reorderable. Quick links reach the same destinations as More apps.
- Home is one of the last features to be built. Until then, the Home page shows the shared component preview.

## Future features

- **Semantic search:** covers the user's own authored notes across modules and semesters. Attached PDFs, OCR and generated answers are not assumed to be included. Keep stable note IDs and a clean text-extraction boundary, without adding a vector service early.
- **Campus shuttle buses:** NUS is the first candidate provider. Confirm API access before promising live arrivals. Never present cached estimates as live, and never sync arrival data through personal Drive storage.

## Open questions

- Whether Ongoing is a user setting, and whether it is on by default.
- Which subset of task and class types each education level uses.
- Calendar day view presentation: a bottom drawer on phones and a dialog on web is preferred, pending review of the implementation.
- Home header actions, spacing, layouts, resizing, layout sync and whether the widget order is final.
- Swipe thresholds and feedback, taken from the chosen gesture implementation and tuned on device.
