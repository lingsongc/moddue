# Moddue Product

What Moddue does and how its workflows behave. Technical decisions are in the [ADL](ADL.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md).

## Implementation status

The current app has shared components, mobile/desktop navigation and General task capture saving to local SQLite. Home shows the component preview; Calendar, Notes and More apps are title placeholders. There is no task list, task editing/deletion, semester/module management, production account connection, sync engine, timetable, notes editor or file workflow yet. The workflows below describe the intended product; they are not claims of completed acceptance. Local milestone and acceptance details are maintained in `docs/plan/`.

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
- Saved edits and pending sync work survive restart. Retrying a saved edit reuses that edit rather than creating another one; moving the device clock backwards does not move later edits behind changes already observed in the same dataset generation. Unrecoverable sync-order metadata errors preserve local work and stop new edits in the affected stream until recovery is possible.
- Connecting a device that has local data to an account that already has cloud data offers three choices: merge, keep cloud, or keep local ([ADL-009](ADL.md#adl-009)). Before acting, it shows what will be added, matched or replaced. Likely matching semesters and modules are suggested, never merged silently, and a record missing on one side is never treated as deleted.
- The connected account is remembered across restarts. The app opens without waiting for Google, and the user is asked to reconnect only when access can't be renewed automatically.
- A device returning after the cloud dataset was replaced preserves its local work and shows the same merge, keep cloud or keep local dialogue. Nothing is automatically replayed or replaced. Cancelling keeps local data with sync publication paused until the choice is resolved.
- If another device replaces the cloud dataset while a full replacement is being confirmed or published, stop the outdated replacement and reopen the same dialogue with the latest cloud data. Preserve local work and ask for fresh confirmation; never silently replace data the user has not reviewed.
- Switching Google accounts preserves each account's local workspace and pending work separately; one account's changes are never uploaded to another.
- Signing out attempts a final two-way sync, uploading pending local edits and downloading the latest structured data and note content, then disconnects Drive. The workspace remains available for continued local-only use. If offline or sync fails, offer retry/cancel or explicit disconnect using cached data, with a warning about stale data and any unuploaded work. Preserve all local work for reconnection. File downloads can be optional; undownloaded files stay clearly unavailable offline.
- Merge follows shared record identity and change history: accept a later change when the other side is unchanged, combine independent changes and retain genuine conflicts. Separately created records are not identical merely because their labels match; suggested semester/module matching still requires confirmation.
- Explicitly deleted records stay deleted during merge. An unchanged stale copy does not create a conflict; concurrent local edits are recoverable and restoration is deliberate. Missing data alone is not proof of deletion.
- Recovery for deleted items, alternatives, replacement/merge copies and note revisions provisionally lasts 30 days, subject to review. Safe sync metadata retention is separate; expiry rules and cleanup remain to be validated.
- Editing a conflicted field from a view that knows of the conflict makes the new value supersede its known alternatives and clears that field's conflict. An unseen concurrent edit can still cause a later conflict. Editing another field does not dismiss the conflict.

## Academic structure

- A **handbook** is one semester. Each **module** is one course enrolment within a handbook. Retaking a course creates a new module.
- Switching handbooks changes what is shown. Older modules and notes are kept.
- Academic calendars are identified by institution, year, term and, where relevant, programme or education level. Breaks, reading/exam periods and individual exceptions are kept distinct.
- The first online academic-calendar source is break information from the [NUS Registrar calendars](https://www.nus.edu.sg/registrar/calendar), where feasible. They are published as documents, not an API. If automatic extraction isn't reliable, use a curated dataset derived from the official document. Keep the source URL, year, term and last verification date. A full NUSMods import is not needed.
- Show the dates and their effect on the timetable before accepting them. Manual corrections are kept, refreshes never overwrite them silently, and a failed refresh keeps the last accepted data. Accepted data is cached offline.

## Tasks

- A task has a title, a module (or **General**, the inbox for unassigned tasks), a type, an optional deadline and a status. Capturing a task never requires setting up a module first.
- Tasks can be created, edited, completed, reopened and deleted (recoverably). Opening a task shows its details with edit options.
- Tasks sort by deadline or by module. There is no manual ordering.
- **Types:** the master list is Assignment, Quiz, Exam, Tutorial, Homework, Admin and Event. Each education level offers a subset, and the list may grow. The Add task form currently shows the full list.
- **Statuses:** Pending, Ongoing and Done (`pending`, `ongoing`, `done`). Ongoing can be turned off. While it is off, ongoing tasks appear under Pending and keep their stored status; turning it back on shows them under Ongoing again.
- **Deadlines:** a task may have no deadline. If a time isn't given it defaults to 23:59. Deadlines are shown in the viewer's current timezone.

### Add task

- **Entry points:**
  - On mobile, the centre navigation button opens a dedicated Add task page.
  - On desktop, Add task opens a dialog.
  - From the calendar on either layout, Add task opens a dedicated page with the selected date filled in. Submitting or cancelling returns to the calendar.
- **Fields:** Title (required), then Module (default General) and Type side by side, then an optional Deadline section. The section has a switch that is on by default; while it is on, Date and Time are required and Time starts at 23:59. The form keeps one draft across a breakpoint change between page and dialog.
- **Mobile actions:** an Add task button at the bottom of the form submits it. While the page is open, the centre navigation button becomes × ("Cancel task") and discards the draft. Browser Back also discards it, and reopening starts a fresh form. After the form closes, Back does not return to it.
- **Return page:** submitting or cancelling returns to the page that opened the form.
- **Desktop actions:** the dialog footer has Cancel and Add task, and the dialog has no header Close button. Escape and backdrop click dismiss it, and focus returns to the sidebar's Add task button.
- **Validation:** an invalid submission keeps the draft and focuses the first missing or invalid field. Deadline dates before 2000 are rejected, which catches two-digit years. Turning the deadline off and on again keeps its values.
- **Saving:** a valid submission saves the task on this device, closes the form and shows "Task saved on this device." on the page it returns to, until the user moves to another page. While saving, the Add task button shows a spinner and further submissions are ignored. If saving fails, the form stays open with the draft and an error. Editing any field clears the error. Retrying an unchanged draft never creates a duplicate. Cancelling while a save is running doesn't stop that save, and its completion never closes a form opened afterwards.
- **Clock changes:** if the deadline time is skipped or repeated by a daylight-saving change in the device timezone, the Time field explains why and asks for another time.
- **Defaults:** new tasks are Pending. General stores the task with no module.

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
- Breaks apply to every class. There are no per-class cancellations or overrides for single dates.
- An imported timetable can be merged into the existing one or replace it. Confirming an import twice never duplicates classes.
- The full timetable is reached through More apps.

## Notes

- Each module has a notebook with nested folders, and there is one general notebook. Tags and backlinks can come later.
- The editor supports visual editing and optional raw Markdown, including tables, code blocks, equations, images and checklists. Formatting is limited to what survives the Markdown round trip; advanced table formatting is left out at first ([ADL-010](ADL.md#adl-010)).
- Notes edited on several devices merge automatically, with recovery history.
- Notes can be read and edited on a phone, though long writing is mainly on desktop.
- Pasted images become managed attachments.
- Core search covers note titles, metadata and downloaded content by keyword.

## Files

- File contents download on demand. Individual files or whole modules can be pinned for offline use.
- Files are separate from notes, and one file can link to several modules, tasks or notes without duplicating it. Files can be renamed, deleted, searched and filtered.
- Replacing a file keeps the earlier version. Uploads show pending or failed states and can be retried; large uploads resume after interruption.
- PDFs are annotated in an external app and re-imported as a new version, keeping the original. Saving back from every external editor is not promised. The browser uses download, edit and re-upload.

## Navigation

- **Mobile (below 768px):** a bottom bar with Home, Calendar, a centre Add task action, Notes and More. Choosing a destination while Add task is open discards the draft, like Cancel task.
- **Desktop (768px and wider):** a sidebar with Add task followed by Home, Calendar, Notes and More apps. It can be expanded or compressed, and starts expanded.
- **More apps:** lists every internal feature, whether or not it has a fixed navigation slot.
- **Placeholder pages:** Calendar, Notes and More apps show only their titles until they are built.
- **Web addresses:** the app is at `moddue.com/app/`, with pages at `#/home`, `#/calendar`, `#/notes` and `#/more`. An unknown page opens Home. `moddue.com` is for the landing page, with other public pages such as `moddue.com/login` beside the app ([ADL-001](ADL.md#adl-001)). The landing and login pages are not built yet.
- **Layouts:** web and mobile page layouts differ substantially while sharing components and domain behaviour. A stretched phone layout is not the web design.
- The app opens on Home.

## Home

- Home is the landing page, navigation label and page title. It shows HomeWidgets: unboxed sections with a tool title, a button that opens that feature, and content.
- **Default widget order:** Study statistics, Timetable, Quick links, Tasks, Modules. Study statistics content is not yet specified and does not add a study-tracking feature.
- Widgets and items will be reorderable. Quick links reach the same destinations as More apps.
- Home is one of the last features to be built. Until then, the Home page shows the shared component preview.

## General usability

- Light and dark themes, keyboard operation and screen-reader support.
- Quick capture with sensible defaults; no mandatory setup for small tasks.
- Skippable onboarding that can be revisited.
- A recovery bin, export, storage usage and understandable error states.

## Future features

- **Recurring assignments:** rules stored separately from occurrences, with stable occurrence keys so two offline devices never create duplicates. Edits can apply to one occurrence or to future ones, and completed occurrences are preserved. Occurrences are generated locally when the app opens.
- **Reminders:** a separate capability from recurrence, needing per-platform validation.
- **Internship tracking:** company, role, link, location, deadline, stage, applied date, next action and notes. Multiple interviews and actions per application, with linked résumé and cover-letter versions. Entry is manual at first.
- **Syllabus parsing:** extract assessment components and weights for review, with source references. Never rescale totals that don't add up to 100%. Scores are stored separately from weights, and manual entry stays available.
- **GPA and study tracking:** explicit grading schemes (including S/U), never assuming NUS rules elsewhere. A study timer and history that survive backgrounding, and the optional study city with sync-safe rewards.
- **In-app PDF annotation.**

- **Semantic search:** covers the user's own authored notes across modules and semesters. Attached PDFs, OCR and generated answers are not assumed to be included. Keep stable note IDs and a clean text-extraction boundary, without adding a vector service early.
- **Campus shuttle buses:** NUS is the first candidate provider. Confirm API access before promising live arrivals. Never present cached estimates as live, and never sync arrival data through personal Drive storage.

## Open questions

- Whether Ongoing is a user setting, and whether it is on by default.
- Which subset of task and class types each education level uses.
- Calendar day view presentation: a bottom drawer on phones and a dialog on web is preferred, pending review of the implementation.
- Home header actions, spacing, layouts, resizing, layout sync and whether the widget order is final.
- Swipe thresholds and feedback, taken from the chosen gesture implementation and tuned on device.
- Task sort direction, tie-breaking and where undated tasks appear.
- Whether the Ongoing setting syncs or is per device.
- Supported file formats, maximum size, and in-app preview versus opening externally.
- Home editing controls, and whether layout syncs or is per device.
- Internship stages (fixed or custom), syllabus input formats, and recurrence patterns.
