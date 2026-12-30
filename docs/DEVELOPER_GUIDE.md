# Developer guide

How to work on Moddue, and the words it uses.

It holds the glossary, setup, commands, builds, deployment and checks, and the rules for code, comments and tests. It doesn't hold what the app does, how it is built or why, which are in the [other documents](../README.md#documentation). Update it when a term, a command, a setup step or a coding rule changes.

**Contents:** [Glossary](#glossary) · [Setup and commands](#setup-and-commands) · [Code rules](#code-rules)

## Glossary

Only words with an exact meaning here, or a different name in the code. Use the same word in the interface, documents and new code where you can.

### Academic

| Word | Meaning | In code |
|---|---|---|
| **Handbook** | One academic period: a semester or trimester, or a whole year at secondary school and JC | `Handbook` |
| **Module** | One course within a Handbook. The interface says Class at secondary school and JC | `Module` |
| **General** | Whatever has no module. Not a record | `moduleId: null` |
| **Timetable class** | One weekly session of a module. One that runs past midnight is stored as two slots | `Slot` when stored, `ClassDraft` while edited or shown |
| **Teaching period** | Week 1 through the last day of exams. Shorter than the Handbook's own dates | `teachingPeriod` |
| **Special week** | A school's break within the teaching period, such as recess or finals | `specialWeeks` |

### Tasks, notes and files

| Word | Meaning | In code |
|---|---|---|
| **Task** | Something to finish, with an optional deadline | `Task` |
| **Event** | Something to attend. Its status comes from its dates and is never stored | `Event` |
| **Type** | What kind of task it is, such as Quiz | `category` |
| **Notebook** | A module's or General's folders, notes and files. Not a record | None |
| **File** | A PDF or image added to Moddue. Images inside notes and on PDFs count too, but stay out of file lists | `Attachment`; `embedded` for those images |
| **Contents** | A file's bytes, kept apart from its record | `contentRef` |
| **Link** | A connection between a file and a task, event or note. It owns nothing | `ContentLink`, or a `file` node in a note's text |
| **Annotation** | One mark on a PDF, kept apart from the PDF. Several pen strokes can share one | `Annotation` |
| **Version** | A full copy of a note's text at one moment | [Note version file](schemas/note-version-file.schema.json) |

### Storage and sync

| Word | Meaning | In code |
|---|---|---|
| **Record** | One synced item of any kind, such as a task or a folder | [Schemas](schemas/README.md) |
| **Dataset** | One complete Moddue workspace: all Handbooks, tasks, notes and files | `appDataId` |
| **Generation** | A number that goes up when a cloud dataset is wholly replaced. Data from an old generation is never merged into a new one automatically | `generation` |
| **Automerge** | The library that merges edits to records. It keeps the history of every change, so it knows which edits were made after seeing others | |
| **Yjs** | The library that merges note text | |
| **Causal history** | Which change came after which. "Later" means made after seeing the earlier change, not at a later clock time | |
| **Conflict** | Two devices set the same field to different values without seeing each other's change. Both values are kept, and one is shown | |
| **Deleted** | In the recovery bin, not erased | `trashed` in the stored record, `deleted` once it is read |
| **Tombstone** | What remains of a deleted record: its ID, history and last values. It keeps the record recoverable and stops old devices bringing it back | |

### Interface

| Word | Meaning | In code |
|---|---|---|
| **Web view, app view** | Moddue in a browser, and Moddue in the Android app. The build decides which, never the window's width | `src/web`, `src/app` |
| **Layout** | The narrow or wide arrangement of the web view or app view. The window's width decides | `data-layout` |

### Words with two meanings

| Word | Could mean | Say |
|---|---|---|
| Class | A module at secondary school and JC, or a weekly session | "Module" or "timetable class" |
| Layout | The narrow or wide arrangement, or a calendar's month and week arrangements | "Layout" or "calendar layout" |
| Version | A saved copy of a note, one device's side of a conflict, a record's place in its history, or the version of a format | "Note version", "conflict version", "document version" or "format version" |
| View | The web view or app view, or a way of showing a page, such as the timetable's current week | "Web view" or "app view", or the page's name with "view" |
| Status | A task's progress, or whether data has synced | "Status" or "sync status" |

## Setup and commands

### Development

Use Node.js 26 LTS and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite to use the web view. `npm run dev:app` serves the app view the Android app bundles, for checking it in a browser.

`npm run seed` starts the web view and opens a page that fills that browser with sample data, dated around today. If a dev server is already running, open `/seed/` on it instead. It fills the web view only. Running it again changes nothing while the sample Handbook exists. In a browser with a connected account, the sample data syncs like any other.

On web, SQLite runs in a worker using OPFS storage. This needs a cross-origin isolated page. The Vite dev and preview servers send these headers, and any web host must send them too:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

The sign-in and file picker helpers, `connect.html` and `pick.html`, are the exception: they need `Cross-Origin-Opener-Policy: same-origin-allow-popups` and no embedder policy. The web build writes these rules into its `_headers` file.

If storage can't start, the app shows an error; there is no in-memory fallback. Clearing browser or app storage removes local data.

### Checks

```sh
npm test
npm run typecheck
npm run build
```

- `npm run build` typechecks, then builds the web view into `dist/web/` and the app view into `dist/app/`. `npm run build:app` builds only the app view; `npm run preview` and `npm run preview:app` serve the builds. Only the built web view registers its service worker, which keeps the app on the device so it reopens offline.
- `npm test` runs the storage, task and sync tests with Node's built-in test runner. They use real SQLite, and the Drive tests use a fake Drive. Node may print an experimental warning for its SQLite module. These tests don't replace the browser, Android or real Drive checks.
- `npm run typecheck` checks `src`, `tests` and `worker`, because the test launcher doesn't check types.
- A test checks the view boundary: `src/web` and `src/app` never import each other, and `src/shared` imports neither.
- **Browser storage checks:** while Vite is running, open `/tests/taskRepository.browser.html` and click **Run browser storage checks**. Test databases start with `check-` and are removed at the end of each run.
- **Two-tab check:** open the same page with `?two-tab=check&role=a` in one tab and `?two-tab=check&role=b` in another, then save from both.

### Web hosting

The web view is served at `app.moddue.com` by a Cloudflare Worker ([why](DECISION_LOG.md#decision-14)), configured in `wrangler.jsonc`. Its static assets serve `dist/web/`, send `index.html` for app paths, and apply the `_headers` file the web build writes, so the live site sends the same headers as the Vite servers. The Worker code in `worker/` only runs for `/api/*`.

- `npm run preview:worker` serves the last build through the Worker locally at `http://localhost:8787`. Run `npm run build` first.
- `npm run deploy` builds, then uploads to Cloudflare. It needs `npx wrangler login` once per machine.

**Timetable parsing** is `POST /api/parse-timetable`: a JPEG body of at most 1 MB with a `Moddue-Device-Id` header. It answers with a [parsing draft](schemas/parsing-draft.schema.json) or a JSON `error`. The Gemini model and the daily limits are `vars` in `wrangler.jsonc`; deleting `DAILY_PARSE_CAP` removes the service cap. Parsing stays off until both secrets are set: the Gemini API key from the Moddue Google account's AI Studio project, and the hash salt:

```powershell
npx wrangler secret put GEMINI_API_KEY
```

```powershell
npx wrangler secret put USAGE_HASH_SALT
```

For `npm run preview:worker`, put `GEMINI_API_KEY=<key>` and `USAGE_HASH_SALT=<any long random text>` in a `.dev.vars` file instead; Git ignores it. Local runs call the real Gemini API and use that key's daily requests, so use a key from a different project than production for testing.

### Android app

The native project is in `android/`. The app name is Moddue and the development application ID is `com.moddue.app`. It needs Java 21 (Android Studio's bundled JDK) and Android SDK platform 36.

```powershell
npm run android:sync
npm run android:open
```

`android:sync` builds the app view into `dist/app/` and copies it into the Android project; rerun it after web changes. `android:open` opens the project in Android Studio, where you pick an emulator and press **Run**. The APK contains the web assets, so it doesn't need Vite running.

To build from a terminal:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. It is a debug build, not a signed release.

**Android storage checks** (both save an undated task through the Add task form):

- With an emulator running, run `node tests/androidSqliteLifecycle.mjs --serial emulator-5554` from the project root. It checks storage across an offline force-stop and reboot. It saves one task, temporarily disables networking, then restores the previous network settings.
- For the activity-relaunch check, run `.\gradlew.bat :app:connectedDebugAndroidTest` from `android/`.

## Code rules

### Writing code

- In a module with one primary export, put imports, types and static configuration above it. Private helpers may follow it.
- Keep state- or ref-dependent callbacks near their use.
- Use explicit domain types at persistence, sync, import and integration boundaries. Validate untrusted runtime input instead of trusting a type annotation.
- Moddue has no real users yet, so change record formats and tables directly, without migrations, compatibility code or optional fields for old data. Say when a change means development data must be reset.
- Preserve existing names and formatting. Avoid broad renames or reformatting without a reason.
- No negative margins in CSS.

### Comments

- Give every non-test `.ts` and `.tsx` file a concise comment that explains its primary component, hook, function, configuration, contract or data collection. Test files are excluded because descriptive test names should communicate their intent.
- Comment a helper function only when its name and body do not already make its purpose clear. Short, self-explanatory helpers need no comment.
- Closely related helpers may share one comment placed above the group instead of each having its own.
- A state value, ref or effect may have a short comment saying why it exists when the code can't show it, such as a timing guard or a focus rule. Never restate what the code does.
- Add no other comments. Keep each comment short and plain.
- Preserve licence notices and tool directives.

### Writing tests

- Test behaviour, not design. A test should fail only when something a user, caller or assistive technology relies on stops working, never because the look or layout changed.
- Behaviour includes what is shown or announced, what a control does when used, keyboard and focus movement, accessible names and roles, returned values and emitted events, stored data, sync results and error handling.
- Keyboard use that standard components give needs no tests or checks of its own, and no feature needs its own keyboard route.
- Design includes which side a tooltip or popover opens on, positions, sizes, spacing, colours, variants, tones, chosen icons, animation details and layout geometry. Do not assert on these.
- Do not assert on styling hooks such as CSS Module class names, inline styles or visual-only attributes. Find elements by role, accessible name, label or visible text; use a class or test attribute only to locate an element whose behaviour the test checks.
- Do not export a constant or helper only so a test can check a design value.
- When a design value carries behaviour, such as a limit that clamps input or a threshold that decides when a swipe commits, test the behaviour it produces rather than the number itself.
