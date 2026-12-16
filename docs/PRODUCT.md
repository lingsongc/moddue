# Moddue Product

What Moddue does and how its workflows behave. Technical decisions are in the [ADL](ADL.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md). Conflict, deletion and recovery rules are owned by [CONFLICT.md](CONFLICT.md).

## Platforms and audience

- Targets are the browser and an Android APK, sharing one codebase ([ADL-001](ADL.md#adl-001)). They have separate views: the **web view** in every browser at every width, phone browsers included, and the **app view** in the Android app. The views share form fields and other components, but not screens ([ADL-013](ADL.md#adl-013)).
- The first users are the developer and friends; public users may follow later. There is no sharing of content between users.
- University students come first, starting with NUS. Other institutions and education levels must remain possible without NUS-specific rules being imposed globally.
- **Academic terminology:** user-facing text uses Module/Modules for polytechnic and university, and Class/Classes for secondary school and junior college. This applies throughout navigation, page titles, forms, filters, sorting, details, counts, notices and validation. Global UI follows the open Handbook; each Handbook card and its details follow that Handbook's own level. Before a Handbook is available, use Class/Classes or level-neutral wording. The storage term remains module.

## Priorities

1. **Core:** sync and conflict handling, timetable parsing, tasks, the deadline calendar, per-module organisation and notes, plus the file and offline support they need.
2. **After the core release:** recurring assignments and reminders.
3. **Lower priority:** GPA, study sessions and internship tracking.
4. **Roadmap:** syllabus assessment-weight extraction, Home customisation, in-app PDF annotation, semantic search over the user's own notes, and campus shuttle-bus information.

## Accounts and offline use

- The whole app works locally without signing in. Connecting a Google account turns on Drive sync ([ADL-007](ADL.md#adl-007), [ADL-008](ADL.md#adl-008)).
- Editing never waits for the network. Sync status and conflict warnings are shown unobtrusively.
- Saved edits and changes waiting to sync survive a restart. Retrying a save never creates a duplicate. Edits from different devices are merged by what each device had seen, not by device clocks ([ADL-009](ADL.md#adl-009)). If storage fails or sync data is invalid, existing work is kept and the user gets an error they can act on.
- The connected account is remembered across restarts. The app opens without waiting for Google, and the user is asked to reconnect only when access cannot be renewed automatically.
- Connection reconciliation, account switching, replacement and sign-out follow [connection and account safeguards](CONFLICT.md#8-connection-replacement-and-account-safeguards).
- Merging, conflicts, deleting and restoring, outdated forms, the recovery bin and how long recovery lasts all follow [CONFLICT.md](CONFLICT.md).

## Academic structure

- **Handbook** is the user-facing name for the container of one academic period. For university and polytechnic students, a Handbook covers one semester or trimester. For secondary school and junior college (JC) students, it covers one academic year, including its two semesters. These periods are not equivalent; the Handbook's scope follows the education context.
- Each **module** is one course enrolment within a Handbook. Retaking a course creates a new module.
- Module setup requires a code for education contexts that use module codes; the title is optional, and the code alone is displayed when no title is supplied. Where the education context has no module codes, a module title is required instead. Duplicate codes, or duplicate titles in contexts without codes, are rejected within one Handbook; they may recur in different Handbooks.
- Module colours are assigned automatically when a module is created; setup has no colour-selection field. Use a stable assignment from the module code or, for contexts without codes, title, preferring unused colours within the Handbook while the palette has unused entries. Keep existing assignments when modules are renamed or other modules are added or removed. Users may optionally change a colour when editing an existing module.
- **Modules page:** leads with General, which is always there, even without a Handbook or while timetable setup is incomplete, and shows how many of its tasks and events are unfinished. Below it, it lists the open Handbook's modules, each with its code and title and its class count. Choosing one opens its module page: the code and title in the module's colour, Edit to change the code, title and colour (with the same checks as setup), and its classes, with Add class or Edit classes opening the Manual timetable editor on that module. Adding and removing modules stays in the Manual timetable editor. Below its classes are the module's tasks and events, finished ones included, with the All, Pending, Ongoing and Done tabs and row actions of the [Tasks page](#all-tasks-page), earliest date first and without its filters or sorting. Their Add opens the add form with that module already chosen. Notes join the module page when they are built.
- **General** holds anything without a module. Its page is like a module's, without Edit or classes, and opens only from its card on the Modules page; it has no sidebar or More entry. General notes join it when they are built.
- Switching handbooks changes what is shown. Older modules and notes are kept. The Handbooks page lists every Handbook with its school, year of study, dates and module count, and starts a New Handbook; choosing a Handbook shows its details and offers Switch. Which Handbook is open is chosen per device and not synced; a device with Handbooks but none open, such as one that joined a synced dataset, opens the one with the latest start date.
- A Handbook includes orientation and the vacation after exams. That vacation belongs to the Handbook that just finished, until the next Handbook starts; summer vacation therefore belongs to Semester 2. Orientation belongs to the incoming Handbook. Handbook dates and the timetable's active dates are distinct (see [Timetable](#timetable)).

### Welcome page

- Shown full screen on a device with no Handbook, before first setup, as five steps: what Moddue is, deadlines, the timetable, syncing between devices, and a choice of how to start.
- **Get started** and **Next** move forward, **Back** moves back, and **Skip** goes straight to the choice. The step dots, the arrow keys and swiping the illustration also move between steps.
- **Continue with Google** is for data already on another device: it connects the account and syncs. If a Handbook arrives, the latest one opens and setup is skipped; if the account has none, first setup opens. If connecting is cancelled or the sync fails, the welcome page stays, with the error.
- **Continue on this device** opens first setup.
- Under the choice, a line says that continuing means agreeing to Moddue's Terms of Service and Privacy Policy.
- It is shown only then; there is no way back to it.

### Creating a Handbook

- Handbook creation is one full-screen flow, outside the app's navigation, with two entries. **First setup** opens automatically when the device has no Handbook, after the [welcome page](#welcome-page); it has no Cancel, so it always ends with a Handbook (only the timetable step can be skipped), and finishing opens Home in that Handbook. **New Handbook** opens from inside the app, for example for a new semester; every step has Cancel, which returns to the current Handbook and asks before discarding a started draft.
- The two entries share the same pages, fields, validation, date estimates, draft saving and skippable timetable step with its warning. A new Handbook prefills education level and institution from the current Handbook and advances the academic period and year of study to the next term (Semester 1 to Semester 2, Semester 2 to Semester 1 of the next academic year). It warns when a Handbook already exists for the same academic period, and shows how its dates meet the current Handbook's vacation. Modules never carry over: the new Handbook starts with no modules. Confirming it switches to the new Handbook automatically; the previous Handbook is kept and can be switched back to.
- Begin by choosing an education level: Secondary school, JC, Polytechnic or University, then the applicable year or semester. All applicable creation fields are required: academic year, year of study or school level, semester or trimester where applicable, Handbook name, and start and end dates. University asks for the university: NUS, NTU, SMU, SUTD, SIT, SUSS or Others. The Academic Period choices follow the university, under its own names: semesters for NUS, NTU, SMU (Term 1 and 2) and SUSS (July and January Semester), trimesters for SUTD and SIT, and all five for Others. SUTD's academic year opens with Trimester 3 in September. Polytechnic asks for the polytechnic: SP, NP, TP, NYP, RP or Others, each with Semester 1 and 2 (TP's April and October Semester), and Year of Study from Year 1 to 3. Secondary school and JC Handbooks cover the whole year and do not require a semester selector.
- Academic Year (Starting) is a required text field accepting a four-digit year from 1000 through 9999, rather than a fixed list. Prefill the starting year and allow corrections; reject empty, nonnumeric or incorrectly sized entries before continuing. University and polytechnic entries show the corresponding academic-year span (for example, entering 2026 shows 2026/27); Secondary school and JC use the entered calendar year.
- Suggest an editable Handbook name from the academic details. The academic year (such as 2026/27 or 2026) is separate from the student's year of study or school level (such as University Year 2, Secondary 3 or JC 1).
- Setup has four pages: Handbook details, Confirm periods, Special weeks, and timetable setup. Forward actions use Next; earlier pages are reached with Back without discarding the draft. Handbook details has no Set up later action; timetable setup remains skippable. Confirming the Handbook follows review of its periods and special weeks.
- Confirm periods shows the full Handbook period and a teaching period, which starts on Week 1 and runs through the last day of finals. The separate Special weeks page shows the school's breaks under its own names: recess, reading (NTU's revision week, SUSS's self-revision week) and finals for universities, the mid-semester break and examinations for polytechnics (such as TP's Term Break and RP's Final Assessment), as each school has them, and the March, June and September holidays for Secondary school and JC. Special weeks may overlap teaching weeks but not each other, and each must fall within the teaching period; a date problem is shown on its own field. Orientation has no fields of its own: it falls before Week 1 and counts as vacation within the Handbook period. Ordinary teaching blocks and vacation have no separate date fields; vacation is implicit in the Handbook period outside the teaching period.
- Prefill dates for every supported education level, estimating them again when the Handbook details change and keeping the user's edits otherwise; keep every date editable and label the page with "Dates are estimates." Exact source agreement is not required for confirmation. Estimated prefills and manual correction remain available without requiring a live calendar source. General task capture never requires a Handbook.
- After Handbook confirmation, continue to timetable setup, which is the timetable upload with Enter manually beside it for a university Handbook and Enter manually alone for other levels, plus Import from NUSMods for an NUS Handbook, with module setup in that flow rather than a separate Add modules step. This step is skippable. After skipping, the user can enter and use the app, with a warning prompting them to complete timetable setup.
- An uploaded, NUSMods-imported or manually entered timetable completes setup once reviewed and saved. Each clears the setup warning and unlocks timetable views and module-specific features. Uploading an image, pasting a link or entering an unsaved draft alone does not complete setup. A manually entered timetable counts as saved once the Handbook has a saved module, even one without classes; removing every module makes setup incomplete again.
- After skipping timetable upload, General tasks, their deadline calendar, the General notebook and account/settings remain available. Timetable views and module-specific features remain unavailable until timetable setup is completed.
- The user works inside a Handbook. For a Handbook with incomplete timetable setup, a persistent warning at the top of the app, "Timetable not set up.", offers Set up.
- Unfinished setup drafts are saved on the device and resume after closing the app. Drafts stay per device; confirmed Handbooks, modules, timetables and setup completion sync through the connected account.
- Handbook names and dates can be corrected after creation, from Edit in a Handbook's details, without switching to it. Saved dates are kept rather than estimated again. Changing education level, institution or academic period requires review of affected calendar and timetable data; never silently discard it.

### Academic calendar data

- Academic calendars are identified by institution, year, term and, where relevant, programme or education level. Breaks, reading/exam periods and individual exceptions are kept distinct.
- Prefilled dates are a best-effort estimate from a simple date calculation per school, made on the device with no calendar source or network request. Each listed university has its own calculation, matching its published week layout and the days its breaks start on (NUS exams start on a Saturday), and Others uses a general semester or trimester calculation. Polytechnics start Semester 1 on the third Monday of April and Semester 2 26 weeks later; each has its own week layout for the two semesters, and polytechnic Others uses a general one. RP's flexible learning weeks count as teaching weeks. Secondary school and JC use four ten-week terms with the March, June and September holidays. The first period of an academic year starts with an orientation week before Week 1; each Handbook then runs until the next one starts. Avoid annual manual maintenance of a Moddue date list.
- Checking estimates against published calendars can be added later: NUSMods publishes semester start dates in its [repository calendar JSON](https://github.com/nusmodifications/nusmods/blob/master/packages/nusmods-academic-calendar/academic-calendar.json), and the [NUS Registrar calendars](https://www.nus.edu.sg/registrar/calendar) publish official dates as documents, not an API. A full NUSMods import is not needed. Once such checks exist, keep source information where available and distinguish calculated estimates from source-derived data internally.
- Show the dates and their effect on the timetable before accepting them. Manual corrections are kept, refreshes never overwrite them silently, and a failed refresh keeps the last accepted data. Accepted data is cached offline.

## Tasks

- A task has a title, a module (or **General**, the inbox for unassigned tasks), a type, an optional deadline, an optional plain-text description and a status. Capturing a task never requires setting up a module first.
- Tasks can be created, edited, completed, reopened and deleted (recoverably). Opening a task shows its details with edit options.
- Tasks and [events](#events) can be sorted by name, module or date. There is no manual ordering.
- **Types:** the master list is Assignment, Homework, Quiz, Exam, Tutorial and Admin, and may grow. The open Handbook's education level decides which are offered: university and polytechnic offer all but Homework; junior college all but Assignment; secondary school Homework, Quiz, Exam and Admin. A task whose saved type isn't offered keeps it.
- **Statuses:** Pending, Ongoing and Done (`pending`, `ongoing`, `done`). Ongoing is on by default and can be turned off in Account (the More page in the app view). The setting is saved per device and does not sync. While it is off, ongoing tasks appear under Pending and keep their stored status; turning it back on shows them under Ongoing again. The Ongoing tab and status choices are hidden while it is off, and ongoing events are listed under Pending.
- **Deadlines:** a task may have no deadline. If a time isn't given it defaults to 23:59. Deadlines are shown in the viewer's current timezone.

### Events

- An event is something to attend rather than finish. It has a title, a module (or General), a required start and end date, an optional start and end time, and an optional plain-text description. It has no type, deadline or completion.
- With no times, an event takes the full day on each of its dates, whatever the device's timezone. A timed event has both times, and follows the viewer's current timezone like a deadline.
- **Status:** Upcoming, Ongoing or Ended, worked out from the dates and the current time. It can't be set by hand.
- **Dates shown:** a single date when the event starts and ends on one day ("12 Jun"), otherwise a range ("12 - 14 Jun", "28 Jun - 2 Jul"), with times when it has them ("12 Jun, 14:00 - 16:00"). The year is added when it isn't the current one. Lists use a shorter form: a row shows the date and start time ("16 Dec, 10:00") or the range without times ("14 - 16 Dec"), and the calendar's day view shows "10:00 - 16:30", "All day" or the range. Details and screen readers always give the whole text.
- **Midnight:** an event that ends at midnight ends on the day before, shown as 24:00.
- Events can be added, edited and deleted (recoverably). Opening one shows its details.

### Add task or event

- **Entry points:**
  - In the app view, the centre navigation button and every Add in the calendar open a dedicated page.
  - In the web view, Add opens a dialog at every width.
  - Add on a module's page or General's page opens the same page or dialog with that module chosen.
  - In the wider calendar grid, each cell's plus button fills in that cell's date, including adjacent-month dates, and the day view's Add fills in its day.
  - Saving or cancelling an entry added from the calendar returns to the month, selected date and calendar state it was opened from, and the day's list updates after a save. The web dialog returns focus to the button that opened it; in the app, a day sheet that was open is closed.
- **Task or event:** the form starts as a task, and Event is the last option in its Type list. Choosing it shows the event fields, and choosing another type shows the task fields again. Either change keeps the title, module and description, and the page or dialog title and submit button follow it. An existing task or event can't be changed into the other.
- **Task fields:** Title (required), then Module (default General) and Type side by side, then an optional Deadline section, then an optional Description of up to 5,000 characters. The Deadline section has a switch that is on by default; while it is on, Date and Time are required and Time starts at 23:59.
- **Event fields:** Title (required), then Module (default General) and Type side by side, then Dates (required), a Time section and Description. Type is left out when editing an event. The Time section has a switch that is off by default, for a full-day event; while it is on, Start time and End time are required. A calendar date fills in both the start and end date.
- **App view actions:** an Add task or Add event button at the bottom of the form submits it. While the page is open, the centre navigation button becomes × ("Cancel") and discards the draft. Browser Back also discards it, and reopening starts a fresh form. After the form closes, Back does not return to it.
- **Return page:** submitting or cancelling returns to the page that opened the form.
- **Dialog actions:** the footer has Cancel and Add task or Add event, and the dialog has no header Close button. Escape and backdrop click dismiss it, and focus returns to the button that opened it.
- **Validation:** an invalid submission keeps the draft and focuses the first missing or invalid field. Dates before 2000 are rejected, which catches two-digit years. An event's end date can't be before its start date, its end must be after its start, and a date or time with only some of its parts filled in is an error. On a single day, an end time of 00:00 means the end of that day. Turning the deadline or an event's times off and on again keeps their values.
- **Saving:** a valid submission saves the task or event on this device, closes the form and shows "Task saved on this device." or "Event saved on this device." in a [toast](DESIGN.md#toast). While saving, the submit button shows a spinner and further submissions are ignored. If saving fails, the form stays open with the draft and an error, which says so when the edited task or event [was deleted](CONFLICT.md#5-outdated-edit-screens). Editing any field clears the error. Retrying an unchanged draft never creates a duplicate. Cancelling while a save is running doesn't stop that save, and its completion never closes a form opened afterwards.
- **Clock changes:** if a deadline, start or end time is skipped or repeated by a daylight-saving change in the device timezone, its field explains why and asks for another time.
- **Defaults:** new tasks are Pending. General stores the task or event with no module.

### All tasks page

- A dedicated list at `/tasks`, titled Tasks, opened from Tasks in the web sidebar or the app view's More page, with All, Pending, Ongoing and Done tabs. It lists tasks and events together: an upcoming event is under Pending, an ongoing one under Ongoing and an ended one under Done.
- Filters have a task-type group and a module group. The task-type chips follow the open Handbook's education level, using the same types as task capture; Event is always available. A selected type that is unavailable for the open Handbook does not restrict the list. Each allows multiple selections: entries match any selected value within a group and must match both groups. Selecting no task types includes all tasks and events; selecting types shows matching tasks, with Event as a separate choice that includes events. Module choices include General; selecting none includes all modules. One set of sorting chips chooses exactly one of name, module or date, which is a task's deadline or an event's start. A single icon button toggles direction on each press: up for ascending, down for descending, with its accessible name describing the next action. These controls apply to the whole page across all four tabs, and switching tabs keeps the selected task types and modules, sort field and direction. Completed tasks remain available here without the Current tasks widget's time cutoff.
- Name and module sorting start A–Z; date sorting starts earliest first, with undated tasks last. A reverse-order control switches the selected sort direction.
- Undated tasks stay last even when date order is reversed. General follows named modules. Within each module, entries use earliest-date order, with undated tasks last. Equal dates are ordered by name A–Z; equal names use oldest-created first.
- The list includes General entries and those assigned to the open Handbook's modules. Task row actions edit the task, move it to another status or delete it; event row actions edit or delete it; editing preserves filter and sort choices. An unchanged deadline or event date range keeps its original timezone and instants. Deletion follows [the bin rules](CONFLICT.md#6-basic-recovery-bin), with a Restore action in the toast after deletion, which works after moving to another page. Cancel or Save returns from editing to the same list.

### Task details

- Opening a task row shows live details: full title, labelled Module (code and name when available, or General) and Type, deadline with its full date and time (or No deadline), status, and the description with its line breaks when there is one. The deadline follows the device timezone without a separate timezone line. The footer Close action dismisses details; there is no header ×.
- Edit opens the task editor. Save or Cancel returns to details. The Status field offers single-selection chips for Pending, Ongoing and Done; a status must remain selected. Choosing another status saves immediately and keeps details open even if the task leaves the selected list tab. Delete is a separate footer action.
- In the app editor, Save task submits the form and the navigation's Add button becomes × (Cancel), returning to details without saving. No navigation destination is selected while editing. The web editor uses the same form dialog as adding, with Cancel and Save task in its footer.
- Delete moves the task to the bin without a confirmation dialog, closes details after a successful save and offers immediate Restore in a toast under [the bin rules](CONFLICT.md#6-basic-recovery-bin).
- Event details show Title, Module, When, Status and Description, with the same Edit, Delete and Close actions as a task and no status choice.
- Closing details preserves page filters and sorting and returns focus to the opening row, or the selected status tab if that row is no longer shown. Loading and save failures offer Retry; a task deleted elsewhere shows an unavailable notice.

### Conflicting changes

- When two devices change the same field of a task or event differently, the item keeps working with one of the values and is marked with one small indicator, however many fields conflict. The rules are in [structured field conflicts](CONFLICT.md#2-structured-field-conflicts).
- Review opens from the item's action menu and from its details. It shows each device's version of the conflicting fields side by side, named This device or Another device with the time it was changed by that device's clock. Other fields are not listed.
- One version is chosen as a whole. The one shown now comes first, is marked Current and starts selected. When the shown values come from different devices, that mix is offered as a version of its own, named Mixed.
- A version in a module that is no longer available can be read but not chosen.
- Confirm saves the chosen version and clears the indicator. Cancel changes nothing. If another conflicting value arrives while the review is open, the item stays marked after saving.
- The action menu button on rows and cards, and calendar entries, say that the item has conflicting changes in their accessible names.
- If the item is deleted elsewhere while the review is open, the review says so and nothing can be saved.

### Task widgets

- **Current tasks:** a Home kanban widget with Pending, Ongoing and Done, or Pending and Done while Ongoing is off. Show statuses as side-by-side columns when the widget has enough room, and tabs when narrow. It includes every unfinished task. A completed task remains until 48 hours after whichever is later: its deadline or its completion time. A task without a deadline remains for 48 hours after completion. Leaving the widget does not delete the task.
- **Due soon:** a Home widget showing a simple list of unfinished tasks that are overdue or due within the next 24 hours. Completing a task removes it from this widget immediately; there is no completed-task grace period. Tasks without a deadline do not appear.

### Task status interactions

- In the app view, the Current tasks widget's status tabs are tap-only.
- Swiping a task card right moves it forward one status, and swiping left moves it back one. Swipes stop at the ends and do not wrap. A fast swipe or enough travel commits; a short, slow swipe snaps back.
- Every status change is also available without gestures.

## Calendar

- The calendar shows task deadlines, including administrative tasks, and [events](#events). Class sessions belong in the timetable.
- The month page opens on the viewer's current month, with Previous month, Next month and Today controls. It includes General entries and those assigned to the open Handbook's modules, including completed tasks and ended events; undated tasks do not appear. Each deadline falls on its date in the viewer's current timezone. Tasks within a day use earliest-deadline order, with the Tasks page's tie-breakers.
- **Midnight:** a task due at 00:00 appears on the day before, with its time shown as 24:00. Elsewhere its deadline keeps its own date and 00:00.
- **Events:** an event is a bar across its days, above that day's tasks, and continues in the next row when it passes the end of a week. Each day shows as many events and tasks as fit in its cell. When there are more, "+N more" counts the events and tasks left out together and opens the day view. An event is either shown on all its days in a week or left out of that week.
- Weeks start on Monday, or on Sunday when chosen under Week starts on in the [Account page](#navigation). The choice is kept on the device and applies to the calendar and every date picker.
- An empty month shows its dates without an additional empty-state message.
- In the wider month grid, clicking a task or event, or activating it with the keyboard, opens its live [details](#task-details): a dialog in the web view and a bottom sheet in the app view. Editing returns to details; closing details preserves the displayed month and returns focus to the opening card, or Today if the card is no longer visible. Compact month cards remain previews for the day view.
- Below the shared 840px window breakpoint, the web view shows only Month and day. The app offers three calendar states, in order: Expanded month, Month and day, and Week and day. Month and day is the default. Swiping up or down anywhere on the page, including the header, dates and task cards, moves to the next or previous state. One swipe moves one state, however long it is, and the calendar follows the finger. A short, slow swipe goes back to where it was. In Week and day, swiping the task list scrolls it; swiping down from the top of the list returns to Month and day. An opened task's details scroll the same way, and stay open when moving between Month and day and Week and day. A swipe never opens or selects what it started on. Keyboard and assistive technology users can also use a Calendar view selector. Changing state keeps the selected date.
- Expanded month fills the calendar area with compact task titles. Tapping a date or its previews opens the day view in a bottom sheet. Adjacent-month and empty dates can be opened too. Closing returns focus to the opening date and preserves the displayed month.
- Month and day shows the full month above the selected day's cards, with plain module-coloured markers for deadlines and events. Week and day shows only the selected date's week, giving the task list more space. Selecting a date updates the inline day instead of opening a dialog. Previous/Next navigate months in the month states and weeks in the week state, retaining the day where possible. Today selects today and brings its month or week into view.
- The day view shows that day's events and then its deadlines as standard cards, including ended events and completed tasks, in a scrollable section. Inline views place Add beside the date and have no Close action; below the calendar, the task list scrolls by touch in Week and day, and an opened task's details scroll in both inline states. The sheet shows a short date title and previous/next-day controls, with Add and primary Close fixed below the scrolling list. An empty day shows “Nothing on this day.” Loading and failed queries remain distinct from an empty day and failures offer Retry.
- Opening a day-view card replaces the body with live task or event details and Back to day, which restores the selected day's cards. Editing returns to details. Close dismisses the sheet or returns an inline view to its task cards; status changes, deletion and Restore update its task list through the shared task records.
- Home includes a week calendar widget using the week presentation. Its Home placement and content layout follow [Home](#home).

## Timetable

- The timetable's active range runs from the first teaching day through the last day of exams. Orientation and vacation remain part of the [Handbook period](#academic-structure), but recurring classes do not run on those dates. Calendar exclusions suppress classes during breaks and other non-teaching periods within the active range; being inside that range does not itself schedule a class.
- Timetables come from image parsing or, for NUS, a pasted NUSMods share link, each followed by review and correction, or from manual entry. Parsing and link import need internet access but not a Google account. Parsing shows clear messages when it fails or runs out of quota, and link import when a link can't be read. Manual entry always remains available ([ADL-011](ADL.md#adl-011)).
- Basic manual setup uses one page with class sessions entered directly beneath their module. Add classes within the module without selecting that module again. Completed module sections collapse to a summary and can be reopened to edit; Add another module starts the next section. Within an open module, one class can be expanded to edit at a time; the others show their day, time, weeks, type, group and location summary. Opening a class or adding another closes the previously open class. Existing classes start collapsed and a newly added class opens for entry. Collapsing keeps unsaved values; the module’s Done saves its classes together, reopening an invalid class if validation fails. There are no separate Modules, Classes or Review phases. Each session requires a module, weekday, start time and end time, and repeats every week, in odd weeks or in even weeks (every week unless changed); location, class type and group are optional. An odd-week and an even-week class at the same time don't overlap. All seven weekdays are available. Module input follows the [education-context requirements](#academic-structure).
- Completing basic manual setup requires at least one saved module, which may have no sessions. Overlapping classes show a warning but can be saved; invalid time ranges and exact duplicate sessions are rejected.
- Recurring class times retain the saved timetable timezone, with Asia/Singapore as the default when no institution-specific timezone is known. Manual entry has no timezone control. Changing the device timezone never moves stored recurring class times.
- **Class types:** optional, and follow the Handbook's school where it has its own list. NUS offers Lecture, Tutorial, Lab, Recitation, Sectional, Seminar and Workshop; NTU offers Lecture, Tutorial, Lab, Seminar, Design and Project; SMU offers Seminar and Workshop; SUTD offers Lecture, Classroom, Studio, Lab and Remedial; SIT offers Lecture, Tutorial, Lab, Workshop, Practical, Project and Seminar; SUSS offers Seminar and Lab; other universities, polytechnics and junior colleges offer Lecture, Tutorial and Lab; secondary school offers Class and Lab. Every school also offers CCA. A saved type the Handbook doesn't offer, such as one from an import, is kept and stays selectable.
- Odd/even weeks, explicit week lists, weekends and late-night classes are supported. A class crossing midnight is split into two slots.
- Never silently drop a class (including weekend classes) or invent missing details.
- Breaks apply to every class. There are no per-class cancellations or overrides for single dates.
- An imported timetable can be merged into the existing one or replace it. Confirming an import twice never duplicates classes.
- The full timetable is reached through More apps in the app view and the sidebar in the web view. It shows the open Handbook's saved classes and updates as they change. With no Handbook it offers Create Handbook; with no saved classes it offers Enter timetable, which opens [manual entry](#navigation). Edit timetable in the page header also opens manual entry. Pressing a class shows its details (module, day and times, its weeks when it doesn't run every week, type, location, group, and the timezone when it differs from the device's) with Edit, which opens manual entry with that class's module expanded, and Delete, which asks first and moves the class to the [bin](CONFLICT.md#6-basic-recovery-bin).

## Notes

- Each module has a notebook with nested folders, and there is one general notebook. Tags and backlinks can come later.
- The editor supports visual editing and optional raw Markdown, including tables, code blocks, equations, images and checklists. Formatting is limited to what survives the Markdown round trip; advanced table formatting is left out at first ([ADL-010](ADL.md#adl-010)).
- Multi-device note editing and history follow the [note recovery contract](CONFLICT.md#7-notes-and-binary-versions).
- Notes can be read and edited on a phone, though long writing is mainly in the web view on a computer.
- Pasted images become managed attachments.
- Core search covers note titles, metadata and downloaded content by keyword.

## Files

- File contents download on demand. Individual files or whole modules can be pinned for offline use.
- Files are separate from notes, and one file can link to several modules, tasks or notes without duplicating it. Files can be renamed, deleted, searched and filtered.
- File replacement/version recovery follows [binary version rules](CONFLICT.md#7-notes-and-binary-versions). Uploads show pending or failed states and can be retried; large uploads resume after interruption.
- PDFs are annotated in an external app and re-imported under the [binary version rules](CONFLICT.md#7-notes-and-binary-versions). Saving back from every external editor is not promised. The browser uses download, edit and re-upload.

## Navigation

- Each view has its own navigation and pages. The app view's navigation and More page together cover what the web view's sidebar holds.
- **App view:** Home, Calendar, an Add action for tasks and events, Notes and More, in a bottom bar, or in a navigation rail on the left edge of wide windows such as tablets in landscape ([layouts](DESIGN.md#layouts)). Choosing a destination while the Add page is open discards the draft, like Cancel.
- **Web view:** a sidebar with Add followed by Home, Calendar, Notes and every other internal feature, and an account button at the bottom showing who is connected (or Not connected) and the sync status, which opens Account. The sidebar can be expanded or compressed, and starts expanded. Narrow windows, phone browsers included, always show it compressed, with a menu that opens the full sidebar with labels, and never use the app view's bottom bar or More ([layouts](DESIGN.md#layouts)).
- **Account page:** the web view's Account (`/account`) and the app view's More (`/more`) are the same page. It starts with the Google account: who is connected and the sync status, with Continue with Google or Reconnect. Settings follow (Theme and Week starts on), then, while an account is linked, Sync now and Disconnect, which syncs first.
- **More apps (app view):** More also lists every internal feature that has no fixed navigation slot, above Settings.
- **New Handbook entry:** New Handbook on the Handbooks page opens the full-screen [Handbook creation flow](#creating-a-handbook) at `/handbook-setup`; the no-Handbook empty states open it as Create Handbook.
- **Manual timetable entry:** Manual timetable opens the combined module and weekly class editor at `/manual-timetable`, from Edit timetable and Enter timetable on the Timetable page and from the setup warning's Set up; it has no sidebar or More entry of its own. It edits the open Handbook's modules and classes, which are saved on the device when a module is finished (Done, or moving to another module); deleting a saved module asks first, saying how many classes and tasks go to the bin with it, and then offers Restore, which brings back the module with all of them ([CONFLICT.md section 3](CONFLICT.md#containers-and-shared-files)). Without a Handbook it offers Create Handbook instead. It also shows an uploaded image's classes for review (Upload timetable).
- **Upload timetable:** the timetable step of Handbook setup is the upload itself, with no separate page and no entry outside setup. Reading timetable images is offered for university Handbooks only, because the reading model's terms exclude services likely to be used by under-18s; other levels see a notice with Enter manually instead. Before the first upload on a device, the user is asked once whether they are 18 or older. I'm under 18 leaves Enter manually only on that device, and the answer is kept on the device and never sent. A large box takes the image: clicking or tapping it opens the file picker or camera, and the web view also accepts a dropped image. The image appears in the box as a preview, and a separate Parse button reads it. The image is shrunk on the device before it is sent. It is read by Google Gemini, which may use it to improve Google's services, and the upload says so; Moddue does not store it. The reading follows the open Handbook's education level and, for universities and polytechnics, its school. The result opens in a dialog (web view) or sheet (app view) listing each module's code and name with its classes counted by type, such as 2 Lectures, 1 Tutorial, and whether it is new, adds new classes or is already in the timetable. A module the model listed twice, or a class it detected twice, is shown once. Upload another discards the result without saving anything. Continue saves every module that can be saved as read and finishes setup. Edit manually saves them and opens Manual timetable. A module that can't be saved as read, such as a university module with no code, is flagged, left unsaved and opened for correction in Manual timetable under a notice with Discard. Modules match the Handbook's own by code, or by title at secondary school and JC, and classes already saved are skipped, so uploading the same image again adds nothing. A class whose details changed is added beside the old one, not replacing it, and classes missing from the image are kept; Manual timetable shows overlaps to remove. Class types written as the school abbreviates them become its own types, such as TUT as Tutorial, DLEC as Lecture at NUS, LEC/STU as Lecture at NTU and SC as Classroom at SUTD; any other type is kept as shown. At NTU and SMU, where classes take whole blocks of half an hour and an hour, a class fills the blocks it is in: an NTU class shown as 09:30 to 10:20 runs 09:30 to 10:30, and an SMU class shown as 8:15 to 11:30 runs 08:00 to 12:00. Week numbers the image gives are simplified: three or more weeks in a row mean every week, and three or more every other week mean odd or even weeks; other lists are kept as listed. Classes whose weeks the image didn't show run every week. The result stays on the device until it is saved or discarded, so reloading brings it back instead of using another reading. A failure, such as no connection, a reached limit, an unreadable result or no timetable in the image, shows a message and keeps Enter manually available. Without a Handbook it offers Create Handbook instead.
- **Component preview:** a temporary Components destination at `/components` in the web view's sidebar. It is separate from Home and not part of the app view.
- **Addresses:** the web view is at `app.moddue.com`, with Home at the root and pages at `/tasks`, `/calendar`, `/notes`, `/handbooks`, `/timetable`, `/modules` and `/account`. The app view uses the same path style inside the Android app, with `/more` and the page for adding a task or event at `/add-task`; in the web view Add is a dialog and the address doesn't change. An address that isn't a page of the current view opens Home ([ADL-001](ADL.md#adl-001)).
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

- Light and dark themes, keyboard operation and screen-reader support. Theme is System, Light or Dark, chosen on the Account page; System follows the device, and the choice is kept on that device and does not sync.
- Quick capture with sensible defaults; no mandatory setup for small tasks.
- A recovery bin keeps deleted and replaced items for 30 days ([CONFLICT.md section 6](CONFLICT.md#6-basic-recovery-bin)).
- Portable backup and restore works without Google and is part of the first release ([CONFLICT.md section 8](CONFLICT.md#8-connection-replacement-and-account-safeguards)).
- Show storage usage and understandable error messages.

## Future features

- **Recurring assignments:** rules stored separately from occurrences, with stable occurrence keys so two offline devices never create duplicates. Edits can apply to one occurrence or to future ones, and completed occurrences are preserved. Occurrences are generated locally when the app opens.
- **Reminders:** a separate capability from recurrence, needing per-platform validation.
- **Internship tracking:** company, role, link, location, deadline, stage, applied date, next action and notes. Multiple interviews and actions per application, with linked résumé and cover-letter versions. Entry is manual at first.
- **Syllabus parsing:** extract assessment components and weights for review, with source references. Never rescale totals that don't add up to 100%. Scores are stored separately from weights, and manual entry stays available.
- **GPA and study tracking:** explicit grading schemes (including S/U), never assuming NUS rules elsewhere. A study timer and history that survive backgrounding, and the optional [study city](#study-city).
- **In-app PDF annotation.**
- **Semantic search:** covers the user's own authored notes across modules and Handbooks. Attached PDFs, OCR and generated answers are not assumed to be included. Keep stable note IDs and a clean text-extraction boundary, without adding a vector service early.
- **Campus shuttle buses:** NUS is the first candidate provider. Confirm API access before promising live arrivals. Never present cached estimates as live, and never sync arrival data through personal Drive storage.

### Study city

- A lightweight city builder that supports studying and stays secondary to the academic tools. Ordinary buildings appear automatically through study progress; users choose and place distinctive special buildings for more interaction.
- One lasting city spans all Handbooks. Starting a new semester does not reset it. City progress and building placements sync across devices through the connected account, with rewards safe against duplicate application.
- The visual direction is in [DESIGN](DESIGN.md#study-city); the rendering approach is in [ADL-016](ADL.md#adl-016).
- Resource and reward rules, the building catalogue, movement and replacement of ordinary buildings, and any effects from neighbouring buildings remain open. Concurrent offline placement and spending behaviour must be decided before implementation.

## Open questions

- Home header actions, spacing, which widget sizes each widget offers, editing controls and final widget order, including placement of Current tasks and Due soon. Settle the initial arrangement for a column count with no saved layout, how size preferences apply across column counts, and when automatic packing expands widgets or fills gaps. For today's cropped timetable, settle the no-classes state.
- Swipe thresholds and feedback, taken from the chosen gesture implementation and tuned on device.
- Supported file formats, maximum size, and in-app preview versus opening externally.
- Internship stages (fixed or custom), syllabus input formats, and recurrence patterns.
- Study city gameplay and concurrent offline changes, as listed under [Study city](#study-city).
