# Moddue

React + TypeScript application using Vite and React Aria Components, packaged for Android with Capacitor. The current shell has mobile bottom navigation, a desktop sidebar, a component preview on Home and a draft-only Add task form. The SQLite storage layer and its tests exist, but the form is not connected to it yet.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Add task opens a page on mobile and a dialog on desktop.

On web, SQLite runs in a worker using OPFS storage. This needs a cross-origin isolated page. The Vite dev and preview servers send these headers, and any web host must send them too:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

If storage can't start, the app shows an error; there is no in-memory fallback. Clearing browser or app storage removes local data. Android Auto Backup is disabled, so reinstalling the app does not restore an old database.

## Icons

Use Keyline Icons through the shared `src/components/Icon.tsx` wrapper. Personalised SVGs in `public/icons` replace the pack's Home, Calendar, Notes and More apps icons, in outlined and filled forms. See [icon usage](docs/DESIGN.md#icons).

## Validation

```sh
npm test
npm run typecheck
npm run build
```

- `npm test` runs the storage tests with Node's built-in test runner and real SQLite. Node 24 may print an experimental warning for its SQLite module. These tests do not replace browser OPFS or Android lifecycle checks.
- `npm run typecheck` checks both `src` and `tests`, because the test launcher doesn't check types.
- **Browser storage checks:** while Vite is running, open `/tests/taskRepository.browser.html` and click **Run browser storage checks**. Test databases start with `check-` and are removed at the end of each run.
- **Two-tab check:** open the same page with `?two-tab=check&role=a` in one tab and `?two-tab=check&role=b` in another, then save from both.

## Android app

The native project is in `android/`. The app name is Moddue and the development application ID is `com.moddue.app`. It needs Java 21 (Android Studio's bundled JDK) and Android SDK platform 36.

```powershell
npm run android:sync
npm run android:open
```

`android:sync` builds the web app and copies it into the Android project; rerun it after web changes. `android:open` opens the project in Android Studio, where you pick an emulator and press **Run**. The APK contains the web assets, so it doesn't need Vite running.

To build from a terminal:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location android
.\gradlew.bat assembleDebug
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. It is a debug build, not a signed release.

**Android storage checks** (these drove the earlier title-and-Save page and must be rewritten for the Add task form before they pass again):

- With an emulator running, run `node tests/androidSqliteLifecycle.mjs --serial emulator-5554` from the project root. It checks storage across an offline force-stop and reboot. It saves one task, temporarily disables networking, then restores the previous network settings.
- For the activity-relaunch check, run `.\gradlew.bat :app:connectedDebugAndroidTest` from `android/`.

## Documentation

- [Product](docs/PRODUCT.md): features and workflows
- [Design](docs/DESIGN.md): visual and interaction specifications
- [Architecture decision log](docs/ADL.md): technical decisions and their reasons
- [Architecture diagram](docs/diagrams/architecture.md)
- [Storage schemas](docs/schemas/README.md) and [sync contracts](docs/schemas/sync-contracts.md)
- [Class diagrams](docs/diagrams/README.md)
