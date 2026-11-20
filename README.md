# Moddue

React + TypeScript application using Vite and React Aria Components.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Save trims and validates the title, then commits a task and pending operation together in IndexedDB. Success appears only after the transaction commits; failures retain the input. The saved-task count is restored after reload. There is no task list or cloud sync yet.

This uses the isolated `moddue-task-prototype` database for persistence feasibility. Its minimal records are separate from the production schemas; this does not finalise the production database or sync protocol. Clearing browser/app storage removes these prototype records. Browser offline cold startup remains unimplemented; the Android APK bundles its assets for offline launch.

## Components

Reusable UI components live in `src/components`. See [Design](docs/DESIGN.md) for component specifications, styling and accessibility rules.

## Validation

```sh
npm run typecheck
npm run build
```

While Vite is running, open `/tests/taskRepository.browser.html` and click **Run storage tests**. The dependency-free browser checks exercise real IndexedDB: committed task/outbox data after reopening, blank-title rejection, rollback when the outbox write fails, and concurrent saves. Each check uses a unique disposable test database. No CLI test runner has been selected.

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

With an emulator running, execute `.\gradlew.bat :app:connectedDebugAndroidTest` from the `android` directory to exercise the bundled form, a local save and saved-count retention after activity relaunch. The check passes on Medium_Phone API 37, including a separate run with Wi-Fi/mobile data disabled and the app force-stopped before launch. Network settings were restored after testing. Broader process-death retention, device reboot, keyboard/Back, rotation, low storage, upgrades, physical devices and screen readers need separate acceptance evidence. App WebView storage and Chrome storage are separate.
