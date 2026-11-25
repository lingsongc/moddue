# Moddue

React + TypeScript application using Vite and React Aria Components. The current app is a minimal local-storage prototype; the full student workspace is not implemented.

## Documentation

- [Design](docs/DESIGN.md): maintained visual rules and shared component values.
- [Architecture and domain diagrams](docs/diagrams/README.md): responsibility boundaries and record relationships.
- [Storage and sync contracts](docs/schemas/README.md): planned record formats and agreed sync direction, separate from prototype SQL.
- [SQLite evidence](docs/plan/sqlite.md) and [editor decision](docs/plan/editor-spike.md): historical checks, carry-forward details and remaining acceptance.

Product planning is tracked in [plan](docs/plan/plan.md), [requirements](docs/plan/requirements.md) and [timeline](docs/plan/timeline.md). Contributor guidance remains in the ignored local AGENTS.md.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The SQLite increment keeps the page limited to title entry, Save and feedback. A task and its queued sync change (pending operation) must save together; success appears only after saving finishes, and failures retain the input. There is no task list or cloud sync yet.

SQLite is the selected local database engine. The storage increment uses the isolated `moddue-sqlite-prototype` database and minimal records, rather than final task/sync schemas. Clearing browser/app storage removes local data. Android Auto Backup is disabled, so reinstalling the app or moving to a new phone does not restore an old copy of the database and its pending changes. Browser offline cold startup remains unimplemented; the Android APK bundles its assets for offline launch.

On web, SQLite runs in a worker using browser-managed OPFS storage. Vite development and preview responses need these headers; configure them on any eventual web host too:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Use a browser with the required OPFS/cross-origin-isolation support. Storage startup failure must be shown explicitly; there is no temporary in-memory fallback. Host headers and the eventual Google sign-in flow need joint validation before deployment. Android uses native SQLite through Capacitor and does not use the browser OPFS route; its device evidence is still partial (see [SQLite evidence](docs/plan/sqlite.md)).

## Components

Reusable UI components live in `src/components`. See [Design](docs/DESIGN.md) for component specifications, styling and accessibility rules.

## Validation

```sh
npm test
npm run typecheck
npm run build
```

`npm test` uses Node's built-in test runner with a TypeScript launcher and real SQLite. It checks the shared database/repository behaviours; it does not substitute for browser OPFS or Android lifecycle checks. The launcher does not check types, so `npm run typecheck` checks both `src` and the tests (through `tests/tsconfig.json`). Node 24 may print an experimental warning for its built-in SQLite module.

While Vite is running, open `/tests/taskRepository.browser.html` and click **Run browser storage checks** for the real browser-storage checks. Test databases are separate from the main app database; their names start with `check-`, and each run removes them from browser storage at the end (files still open in another tab stay until the next run). For the two-tab check, open that path with `?two-tab=check&role=a` in one tab and `?two-tab=check&role=b` in another, then save from both.

Check the page separately: empty/whitespace submission shows validation; click or Enter saves once; successful save clears the submitted title; reload restores the saved count. Browser resizing does not replace Android or screen-reader acceptance testing.

## Android App

Capacitor 8.6.2 wraps the shared React application. The native project is `android/`, app name is Moddue and the development application ID is `com.moddue.app`. Java 21, Android SDK platform 36 and the generated Gradle wrapper are used for this prototype.

```powershell
npm run android:sync
npm run android:open
```

The first command builds React and copies the output into the Android project; rerun it after web changes. The second opens `android/` in Android Studio. Select a phone emulator and press **Run**. Use Android Studio's bundled JDK 21 for Gradle. Capacitor has no `server.url` configured: the APK contains the web assets and does not require Vite or port forwarding.

To build from a terminal on this machine:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug
```

The debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Generated assets, builds, caches and machine-local SDK paths are excluded by `android/.gitignore`. This is a debug build, not a signed release or store deployment.

With a test emulator running, run `node tests/androidSqliteLifecycle.mjs --serial emulator-5554` from the project root for the offline force-stop/reboot storage check. It adds one task, temporarily disables networking and restores the prior network settings. For the smaller activity-relaunch check, run `.\gradlew.bat :app:connectedDebugAndroidTest` from `android/`. Both checks passed on the final SQLite build on one emulator; see the acceptance notes for details.

See [SQLite acceptance](docs/plan/sqlite.md) for the checked behaviours and remaining limitations.
