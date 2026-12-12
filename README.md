# Moddue

React + TypeScript application using Vite and React Aria Components, packaged for Android with Capacitor. There are two views: the web view (`src/web`) has a sidebar, always compressed in windows narrower than 840px with a menu that opens it in full, with a temporary Components tab, and the Android app view (`src/app`) has a bottom bar, or a navigation rail in windows 840px and wider, and a More page; its form pages keep a centred column in wide windows. New Handbook on the Handbooks page (web sidebar, app More) opens full-screen Handbook setup with Cancel and editable sample dates; it saves the Handbook locally, without calendar integration, and its timetable step links to Manual timetable. The Modules page (web sidebar, app More) shows each module as a card in its colour and opens a module page with its classes and Edit for code, title and colour. Manual timetable opens a separate page from the Timetable page and the setup prompts for adding modules and their weekly classes together in expandable sections on one page; it saves them to the open Handbook, and Timetable shows them, with an Edit button and class details. A welcome page comes before first setup and can bring over an existing Google account's data. Home is empty; Calendar and Notes are blank title pages; Tasks opens from the web sidebar and app More, with status tabs, page-wide module filtering and sorting, task rows opening details in a web dialog or app bottom sheet, editing, status changes, and deletion with immediate Restore; Account (web sidebar) and More (app) are one Account page with the Google account (Connect, Reconnect, and Disconnect, which syncs first), Theme (System, Light, Dark), feature tiles in the app view, and a Sync now row that syncs tasks, Handbooks and timetables with the account's Google Drive; a device with its own records can merge them into an account that already has records. On Android, Google access renews silently. Add task saves General or module tasks to local SQLite storage. Sync also runs by itself on open, after reconnecting, when the app returns to the foreground or comes back online, and shortly after a task, Handbook or timetable change is saved; a cloud icon at the bottom of the sidebar (web) or in the page header (app) shows whether this device's data is local only, syncing, synced or not synced yet.

## Development

Use Node.js 26 LTS and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite to use the web view. `npm run dev:app` serves the app view the Android app bundles, for checking it in a browser. Add task opens a dialog in the web view and a page in the app view. A saved task returns you to the page you came from with a confirmation.

On web, SQLite runs in a worker using OPFS storage. This needs a cross-origin isolated page. The Vite dev and preview servers send these headers, and any web host must send them too:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

If storage can't start, the app shows an error; there is no in-memory fallback. Clearing browser or app storage removes local data.

## Validation

```sh
npm test
npm run typecheck
npm run build
```

- `npm run build` typechecks, then builds the web view into `dist/web/` and the app view into `dist/app/`. `npm run build:app` builds only the app view; `npm run preview` and `npm run preview:app` serve the builds. Only the built web view registers its service worker, which keeps the app on the device so it reopens offline ([ADL-014](docs/ADL.md#adl-014)).

- `npm test` runs the storage, task and sync tests with Node's built-in test runner. They use real SQLite, and the Drive tests use a fake Drive. Node may print an experimental warning for its SQLite module. These tests don't replace the browser, Android or real Drive checks.
- `npm run typecheck` checks both `src` and `tests`, because the test launcher doesn't check types.
- A test checks the view boundary: `src/web` and `src/app` never import each other, and `src/shared` imports neither.
- **Browser storage checks:** while Vite is running, open `/tests/taskRepository.browser.html` and click **Run browser storage checks**. Test databases start with `check-` and are removed at the end of each run.
- **Two-tab check:** open the same page with `?two-tab=check&role=a` in one tab and `?two-tab=check&role=b` in another, then save from both.

## Android app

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

## Documentation

Each topic has one home; other documents link to it.

- [Product](docs/PRODUCT.md): what the app does and how its workflows behave
- [Design](docs/DESIGN.md): visual and interaction specifications
- [Architecture](docs/ARCHITECTURE.md): how the app is built, and where the detailed contracts are
- [Architecture decision log](docs/ADL.md): technology choices and why they were made
- [Conflict and recovery rules](docs/CONFLICT.md): conflicts, deletion and restore, the bin, and account changes
- [Schemas](docs/schemas/README.md): record formats and data model rules, plus the [sync contracts](docs/schemas/sync-contracts.md) and [Drive record transport](docs/schemas/drive-transport.md)
- [Class diagrams](docs/diagrams/README.md): how records relate
