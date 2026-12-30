# Moddue product

What Moddue does and what the user can rely on.

It holds the purpose of each feature, its rules and limits, and what happens when something goes wrong. It doesn't hold how a screen is arranged, exact wording, addresses or how anything is built: the app shows those. How the interface looks is in [DESIGN](DESIGN.md), technical choices are in the [decision log](DECISION_LOG.md), and conflicts, deletion and recovery are in [CONFLICT](CONFLICT.md). Features not built yet are described in more detail, because there is nothing else to read. Trim them once they are built.

## Platforms and audience

- Moddue runs in the browser and as an Android app. Each has its own view: the **web view** in every browser at every width, phones included, and the **app view** in the Android app.
- The first users are the developer and friends; public users may follow later. There is no sharing of content between users.
- University students come first, starting with NUS. Other institutions and education levels must remain possible without NUS-specific rules being imposed globally.
- **Academic terminology:** the interface says Module for polytechnic and university and Class for secondary school and junior college (JC), following the open Handbook. A Handbook's own details follow that Handbook. This document says module for both.

## Priorities

1. **Core:** sync and conflict handling, timetable parsing, tasks, the deadline calendar, per-module organisation and notes, plus the file, PDF annotation and offline support they need.
2. **After the core release:** recurring assignments and reminders.
3. **Lower priority:** GPA, study sessions and internship tracking.
4. **Roadmap:** syllabus assessment-weight extraction, Home customisation, semantic search over the user's own notes, and campus shuttle-bus information.

## Accounts and offline use

- The whole app works without signing in. Connecting a Google account turns on sync through the user's own Google Drive.
- Editing never waits for the network. Sync status and conflict warnings are shown unobtrusively.
- Saved edits and changes waiting to sync survive a restart, and retrying a save never creates a duplicate. If storage fails or sync data is invalid, existing work is kept and the user gets an error they can act on.
- The connected account is remembered. The app opens without waiting for Google, and asks the user to reconnect only when access can't be renewed by itself.
- Merging, deleting and restoring follow [CONFLICT](CONFLICT.md), and so do [connecting, switching, replacing and signing out](CONFLICT.md#8-connection-replacement-and-account-safeguards).

## Academic structure

- A **Handbook** holds one academic period: a semester or trimester at university and polytechnic, or a whole year at secondary school and JC.
- A **module** is one course taken within a Handbook. Retaking a course creates a new module. A module needs a code where the school uses codes, and a title otherwise. That code or title can't be repeated within a Handbook.
- Each module gets a colour automatically, which stays the same when modules are renamed, added or removed. The user can change it.
- **General** holds anything without a module. It is always there, even without a Handbook, and isn't tied to one.
- A module's page brings together its classes, tasks, events, notes and files. General's page is the same without classes.
- Switching Handbooks changes what is shown and keeps everything else. Which one is open is chosen on each device.
- A Handbook includes orientation before Week 1 and the vacation after exams, until the next Handbook starts. Its dates are wider than the [timetable's](#timetable).

### Welcome page

- A device with no Handbook starts with a short, skippable introduction that ends in a choice.
- **Continue with Google** is for data already on another device. It connects and syncs, then opens the latest Handbook, or first setup if there is none.
- **Continue on this device** opens first setup.
- Continuing means agreeing to the Terms of Service and Privacy Policy, and the page says so.

### Creating a Handbook

- **First setup** opens when the device has no Handbook, and always ends with one. **New Handbook** opens from inside the app and can be cancelled.
- The steps are the Handbook's details, its period, its special weeks, and the timetable. Only the timetable can be skipped.
- The user chooses an education level, then the school, year and term that apply to it. Terms follow each university's own names, and schools use the whole year.
- A new Handbook is prefilled with the next term at the same school. It warns when one already exists for that period. Modules never carry over, and the previous Handbook is kept.
- **Special weeks** are the school's breaks, under its own names. They fall within the teaching period, may overlap teaching weeks, and can't overlap each other.
- Until the timetable is set up, the app reminds the user. Tasks, the calendar, General and settings work, while the timetable and module features wait. Setup is complete once a module has been saved, even one without classes.
- An unfinished setup is kept on the device and resumes later.
- A Handbook's name and dates can be corrected at any time, without switching to it. Changing its level, school or period requires a review of the dates and timetable it affects, and never silently discards them.

### Academic calendar data

- Dates are prefilled as estimates, worked out on the device from each school's usual calendar, and labelled as such. For NUS, Week 1 comes from NUSMods' published calendar when the device is online.
- Every date can be edited, and the user confirms them before they are used. A correction is never overwritten.
- Moddue keeps no list of dates that needs updating every year.
- Checking estimates against published calendars can be added later: NUSMods publishes semester start dates as [data](https://github.com/nusmodifications/nusmods/blob/master/packages/nusmods-academic-calendar/academic-calendar.json), and the [NUS Registrar](https://www.nus.edu.sg/registrar/calendar) publishes official dates as documents. Such checks would keep the source, tell estimates from published dates, show their effect before they are accepted, and keep the last accepted dates when a refresh fails.

## Tasks

- A task is something to finish. It has a title, a module or General, a type, an optional deadline, an optional description and a status. Capturing one never requires setting up a module first.
- **Types** depend on the education level: assignments, homework, quizzes, exams, tutorials and admin. A task keeps a type its level doesn't offer.
- **Statuses** are Pending, Ongoing and Done. Ongoing can be turned off on each device; ongoing tasks then show as Pending and keep their real status.
- **Deadlines** are optional and default to 23:59. They are shown in the viewer's current timezone.
- **Exams** have a date, a start and an end instead of a deadline, and also appear in the [timetable](#timetable).
- Every change of status is available without a gesture.

### Events

- An event is something to attend. It has a title, a module or General, a first and last date, optional times and an optional description.
- Without times it takes the whole of each day, whatever the timezone. With times it follows the viewer's timezone, like a deadline.
- It is upcoming, ongoing or ended according to its dates, and that can't be set by hand.

### Add task or event

- Tasks and events share one form, opened from anywhere in the app. It fills in the module or the date it was opened from, and returns there afterwards.
- An existing task can't become an event, or the reverse.
- A mistake keeps everything typed and points to the first problem. Leaving a new entry discards it.
- If saving fails, the form stays open with its contents and says why, including when the item [was deleted](CONFLICT.md#5-outdated-edit-screens). Trying again never creates a duplicate.
- A time that a clock change skips or repeats must be chosen again.

### All tasks page

- One list holds tasks and events, split by status. It can be filtered by type and module, and sorted by name, module or date. There is no manual order.
- It covers General and the open Handbook's modules, finished tasks included. Undated tasks always come last.
- Filters and sorting stay in place while the user edits an item or changes tab.

### Task details

- Opening a task or event shows its details, kept up to date, from which it can be edited or deleted. A task's status can be changed there directly.
- Deleting needs no confirmation and offers Restore straight away. It follows [the bin rules](CONFLICT.md#6-basic-recovery-bin).
- Details list the files linked to the item. Files can be added, linked and unlinked there; unlinking never deletes the file.

### Conflicting changes

- When two devices change the same field differently, the item keeps working with one value and shows one small mark ([rules](CONFLICT.md#2-structured-field-conflicts)).
- Reviewing it shows each device's version of the conflicting fields side by side, with the time each was changed. The user chooses one whole version, or keeps the mix shown now.
- A change that arrives during the review isn't lost: the item stays marked.

### Task widgets

- **Current tasks:** a Home kanban widget with Pending, Ongoing and Done, or Pending and Done while Ongoing is off. Show statuses as side-by-side columns when the widget has enough room, and tabs when narrow. It includes every unfinished task. A completed task remains until 48 hours after whichever is later: its deadline or its completion time. A task without a deadline remains for 48 hours after completion. Leaving the widget does not delete the task.
- **Due soon:** a Home widget showing a simple list of unfinished tasks that are overdue or due within the next 24 hours. Completing a task removes it from this widget immediately; there is no completed-task grace period. Tasks without a deadline do not appear.

### Task status interactions

- In the app view, the Current tasks widget's status tabs are tap-only.
- Swiping a task card right moves it forward one status, and swiping left moves it back one. Swipes stop at the ends and do not wrap. A fast swipe or enough travel commits; a short, slow swipe snaps back.
- Every status change is also available without gestures.

## Calendar

- The calendar shows deadlines, exams and [events](#events) for General and the open Handbook's modules, finished ones included. Classes belong in the [timetable](#timetable).
- It shows a month, and opening a day lists everything on it. A day too full for its cell says how many more there are.
- On a narrow screen the month sits above the chosen day. The app can also show the whole month alone, or one week with more room for the list, changed by swiping or with a control.
- Items open their details in place, and closing them returns to the same month and day.
- A deadline at 00:00 appears on the day before, as 24:00, because that is the evening it is due.
- Weeks start on Monday, or on Sunday if chosen on that device.
- Home includes a week calendar widget using the week presentation. Its Home placement and content layout follow [Home](#home).

## Timetable

- The timetable runs from the first teaching day through the last day of exams. Classes run only in teaching weeks, and breaks apply to every class. There are no exceptions for single dates.
- **Weeks** are numbered from Week 1. Recess, reading, exam, holiday and vacation weeks aren't numbered, so numbering continues after a break. A week counts as the kind that covers most of its days.
- **Current** shows one week with its classes and exams. **Overall** shows every class with the weeks it runs.
- A class has a module, a day, a start and an end. It repeats every week, in odd or even weeks, or in chosen weeks. Its type, location and group are optional, and types follow the school's own names. Any day is allowed, and a class may run past midnight.
- Overlapping classes are allowed with a warning. Exact duplicates are not.
- Class times stay as entered and never move with the device's timezone.
- Never silently drop a class or invent a missing detail.

### Entering and importing

- **Manual entry** is always available and needs no connection. The whole timetable is edited on one page, class by class within its module.
- Deleting a module says first what goes to the bin with it, and Restore brings all of it back ([rules](CONFLICT.md#containers-and-shared-files)).
- **NUSMods link:** an NUS student can import a share link. It must be for the Handbook's own semester. Final exams come with it, as exam tasks.
- **Image:** a university student can upload a picture of a timetable. An AI model reads it on Google's servers, and the page says that Google may use it. Moddue doesn't store it. The user first confirms being 18 or older, because of [the model's terms](DECISION_LOG.md#decision-9).
- Neither import needs a Google account, but both need a connection. Reading images has a daily limit.
- **Nothing is saved until the user accepts it.** The result says which modules are new, changed or already there. It is kept on the device until it is saved or discarded, so another reading isn't used up.
- An import can be merged into the existing timetable or replace it. Accepting the same import twice adds nothing.
- When merging, a class whose details changed is added beside the old one, and classes missing from the import are kept. A module that can't be saved as read is left for the user to correct.
- A failure explains itself and leaves manual entry open.

## Notes

- Each module has a notebook with nested folders, and General has one too. Folders hold notes and files together. Notes and files can move anywhere; a folder moves within its module. Tags and backlinks can come later.
- A note saves as the user types. Text typed just before the app closes is kept.
- Returning to Notes opens the note or folder that was open last, at the same place.
- Notes can be read and edited on a phone, though long writing is mainly in the web view on a computer.
- If an open note is deleted elsewhere, editing stops and Restore is offered.

### Writing

- The editor is visual, with optional raw Markdown. It supports headings, lists, checklists, tables, code, links, equations, images and files.
- Formatting is limited to what survives the trip to Markdown and back. A note that can't make that trip without loss stays in the visual editor and says so.
- Markdown changes apply only to the parts that were edited, and Undo covers both ways of editing.
- Equations are typed as they will look, without knowing LaTeX, which can also be edited directly.
- An image added to a note belongs to that note and stays out of file lists. An image from a web address is shown as a link and never loaded, because loading it would tell the site the note was opened.
- A file can be placed in the text, by name or by adding a new one. That is a link: deleting it unlinks the file and never deletes it.

### Versions

- A note keeps its earlier versions from the last 30 days, from every device, about one an hour and one before each risky change. They can be previewed offline.
- Restoring a version is a new edit, and the text it replaces is kept as a version too.
- How edits from several devices combine is in [notes and files](CONFLICT.md#7-notes-and-files).

### Browsing and searching

- Notes shows the open Handbook's modules as folders, with General's own items below them, as a grid or a list. The choice is kept on the device.
- Items are selected, dragged, cut, copied and pasted as in Google Drive or a file explorer, by mouse or touch. Whatever can be dragged can also be moved from a menu. A copy is independent of the original.
- Search finds folders and files by name, and notes by title or text. Every word must match. It covers the open folder and what is inside it, or General and the open Handbook's modules from the overview, and works offline. The text inside PDFs and images isn't searched.

## Files

- Files are PDF, PNG, JPEG or WebP, up to 50 MB each. One that can't be added is named with the reason, and the others are still added.
- A file is listed in one folder and can be linked to any number of tasks, events and notes without being copied. [Linking and deleting](CONFLICT.md#3-deletion-and-deliberate-restoration) don't affect each other.
- A file's contents never change. A PDF changed in another app is added as a separate file.
- A copy can be saved outside Moddue at any time, or shared on Android. Moddue then forgets it.

### On this device and in Drive

- With an account connected, contents upload to the hidden part of the user's Drive and count against its storage. Without one, files stay on the device.
- A file not on this device downloads when it is opened, and is then available offline. Transfers continue where they left off, and each file shows its state and what went wrong.
- Android can limit transfers to Wi-Fi, which is the default. Opening a file on mobile data then asks first.
- Downloaded copies are a cache of up to 1 GB, and those opened longest ago are cleared first. **Only copies safely in Drive are ever cleared**, never contents that exist only here.
- **Available offline** keeps a file or a whole folder on this device for good, including files added to that folder later. It is chosen on each device and never counts towards the cache.

### Google Drive copies

- The user can save a file or folder to their own My Drive, and add files from it. Both make independent copies: changing one never affects the other.
- Copies go into a Moddue folder that mirrors the modules and folders. Saving again skips what is already there. An annotated PDF is saved with its annotations, and again as a new copy once they change.
- Moddue sees only the files the user picks or saves. Refusing that access doesn't stop syncing, and it can be allowed later.

### Annotating PDFs

- PDFs open in Moddue's own viewer, with search and zoom, over the page they were opened from. They can also be opened in another app.
- The tools are highlight, underline, strikethrough, pen, freehand highlighter, eraser, comments, text boxes, shapes and pictures. Any mark can have a note.
- **Annotations are a layer over the PDF.** They stay editable, save by themselves, sync by themselves and aren't written into the PDF.
- Each stroke can be selected, moved, restyled, deleted and undone by itself. Several annotations can be changed together in the ways they all allow.
- Holding the pen still at the end of a stroke tidies it into a straight line, a rectangle or an ellipse. Anything unclear stays as drawn, and Undo brings back the stroke.
- Fingers draw until a pen is first used on the device. After that a finger scrolls, unless the user turns drawing by finger back on. Two fingers always scroll and zoom, and a resting hand leaves no mark.
- Annotations already in a PDF become editable when it is added, whoever made them. Any that Moddue would damage stay in the PDF, readable but not editable. Moddue takes the editable ones out of its own copy, so a copy without annotations lacks them too. The file the user added from is never touched.
- A PDF that forbids annotations says so and offers no tools. Text boxes can't show Chinese, Japanese or Korean, and suggest a comment instead.
- **Downloading an annotated PDF** offers three copies: marks drawn into the page, which every app shows; editable annotations, which some apps don't show; or none. Moddue never swaps one for another by itself, and never makes a copy that would miss a picture.
- If saving an annotation fails, it stays on the page to try again, and closing the PDF asks first.

## Navigation

- **App view:** Home, Calendar, an Add action, Notes and More, where More holds everything else.
- **Web view:** a sidebar with Add and every feature, and the account and sync status.
- [Layouts](DESIGN.md#layouts) describe how each adapts to the window.
- A feature that isn't built never appears in navigation.
- In the web view, pages and records have addresses that can be refreshed or opened again. A record that isn't on the device says so.
- Android's Back closes whatever is open first, then goes to the previous page. In a PDF, Escape and Back close the innermost thing first and the PDF last.
- **Account page:** the Google account and sync, settings for this device, and the storage used here and in Drive, with a way to clear downloaded files. Disconnecting syncs first.
- The app opens on Home, or on the welcome page when the device has no Handbook.

## Home

- Home is the landing page, navigation label and page title. It shows widgets, each with a tool title, a button that opens that feature, and content.
- The two task widgets are [Current tasks and Due soon](#task-widgets), both opening the dedicated [All tasks page](#all-tasks-page).
- **Default widget order:** Timetable, Quick links, Tasks, Modules. Study statistics joins Home when that feature is implemented; it is omitted until then. The placement of the two task widgets and the final order remain open.
- **Timetable widget:** shows today's timetable as a cropped view of the timetable grid, spanning today's first class through its last. The time axis scrolls horizontally when the full span does not fit. Its initial scroll position brings the current time into view, clamped to the available scroll range.
- **Layout:** Home uses an ordered widget list with snapped grid sizes (for example 1×1, 2×1 or 2×2). The grid adapts automatically to the available space, allowing widgets to expand or smaller widgets to fill gaps while retaining the general order. Users can edit the arrangement for the current column count. The automatic packing rules are in [Open questions](#open-questions).
- **Layout preferences:** save arrangements locally on each device, separately for each grid column count, without syncing them. Nearby window widths that fit the same number of columns adapt the same saved arrangement; returning to a column count restores its arrangement.
- **Customising:** widgets and the items inside them can be reordered at every width, and widgets can be resized wherever more than one column fits. Both views also offer a way to reorder without dragging.
  - **App view:** long-press and drag to reorder, and choose a widget's size from its menu. A phone shows one column with every widget full width; how size preferences apply across viewport layouts remains open.
  - **Web view:** drag to reorder, and drag a widget's edge handles to resize; the size snaps to the set sizes.
- Quick links reach the same destinations as More apps.

## General usability

- Themes are System, Light and Dark, chosen on each device.
- Screen-reader support, and the keyboard use that standard controls give.
- Quick capture with sensible defaults; no mandatory setup for small tasks.
- A recovery bin keeps deleted and replaced items for 30 days ([rules](CONFLICT.md#6-basic-recovery-bin)).
- Portable backup and restore works without Google and is part of the first release ([rules](CONFLICT.md#8-connection-replacement-and-account-safeguards)).
- A new version of the web app installs only when the user reloads, so nothing being typed is lost.
- Show storage usage and understandable error messages.

## Future features

- **Recurring assignments:** rules stored separately from occurrences, with stable occurrence keys so two offline devices never create duplicates. Edits can apply to one occurrence or to future ones, and completed occurrences are preserved. Occurrences are generated locally when the app opens.
- **Reminders:** a separate capability from recurrence, needing per-platform validation.
- **Internship tracking:** company, role, link, location, deadline, stage, applied date, next action and notes. Multiple interviews and actions per application, with linked résumé and cover-letter versions. Entry is manual at first.
- **Syllabus parsing:** extract assessment components and weights for review, with source references. Never rescale totals that don't add up to 100%. Scores are stored separately from weights, and manual entry stays available.
- **GPA and study tracking:** explicit grading schemes (including S/U), never assuming NUS rules elsewhere. A study timer and history that survive backgrounding, and the optional [study city](#study-city).
- **Semantic search:** covers the user's own authored notes across modules and Handbooks. Attached PDFs, OCR and generated answers are not assumed to be included. Keep stable note IDs and a clean text-extraction boundary, without adding a vector service early.
- **Campus shuttle buses:** NUS is the first candidate provider. Confirm API access before promising live arrivals. Never present cached estimates as live, and never sync arrival data through personal Drive storage.

### Study city

- A lightweight city builder that supports studying and stays secondary to the academic tools. Ordinary buildings appear automatically through study progress; users choose and place distinctive special buildings for more interaction.
- One lasting city spans all Handbooks. Starting a new semester does not reset it. City progress and building placements sync across devices through the connected account, with rewards safe against duplicate application.
- The visual direction is in [DESIGN](DESIGN.md#icons-and-illustration); the rendering approach is an [open decision](DECISION_LOG.md#open-decisions).
- Resource and reward rules, the building catalogue, movement and replacement of ordinary buildings, and any effects from neighbouring buildings remain open. Concurrent offline placement and spending behaviour must be decided before implementation.

## Open questions

- Home header actions, spacing, which widget sizes each widget offers, editing controls and final widget order, including placement of Current tasks and Due soon. Settle the initial arrangement for a column count with no saved layout, how size preferences apply across column counts, and when automatic packing expands widgets or fills gaps. For today's cropped timetable, settle the no-classes state.
- Swipe thresholds and feedback, taken from the chosen gesture implementation and tuned on device.
- Internship stages (fixed or custom), syllabus input formats, and recurrence patterns.
- Study city gameplay and concurrent offline changes, as listed under [Study city](#study-city).
