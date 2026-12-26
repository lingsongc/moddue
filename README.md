# Moddue

React + TypeScript application using Vite and React Aria Components, packaged for Android with Capacitor.

## Development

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

If storage can't start, the app shows an error; there is no in-memory fallback. Clearing browser or app storage removes local data.

## Validation

```sh
npm test
npm run typecheck
npm run build
```

- `npm run build` typechecks, then builds the web view into `dist/web/` and the app view into `dist/app/`. `npm run build:app` builds only the app view; `npm run preview` and `npm run preview:app` serve the builds. Only the built web view registers its service worker, which keeps the app on the device so it reopens offline ([ADL-014](docs/ADL.md#adl-014)).

- `npm test` runs the storage, task and sync tests with Node's built-in test runner. They use real SQLite, and the Drive tests use a fake Drive. Node may print an experimental warning for its SQLite module. These tests don't replace the browser, Android or real Drive checks.
- `npm run typecheck` checks `src`, `tests` and `worker`, because the test launcher doesn't check types.
- A test checks the view boundary: `src/web` and `src/app` never import each other, and `src/shared` imports neither.
- **Browser storage checks:** while Vite is running, open `/tests/taskRepository.browser.html` and click **Run browser storage checks**. Test databases start with `check-` and are removed at the end of each run.
- **Two-tab check:** open the same page with `?two-tab=check&role=a` in one tab and `?two-tab=check&role=b` in another, then save from both.

## Web hosting

The web view is served at `app.moddue.com` by a Cloudflare Worker ([ADL-017](docs/ADL.md#adl-017)), configured in `wrangler.jsonc`. Its static assets serve `dist/web/`, send `index.html` for app paths, and apply the `_headers` file the web build writes, so the live site sends the same headers as the Vite servers. The Worker code in `worker/` only runs for `/api/*`.

- `npm run preview:worker` serves the last build through the Worker locally at `http://localhost:8787`. Run `npm run build` first.
- `npm run deploy` builds, then uploads to Cloudflare. It needs `npx wrangler login` once per machine.

**Timetable parsing** is `POST /api/parse-timetable`: a JPEG body of at most 1 MB with a `Moddue-Device-Id` header. It answers with a [parsing draft](docs/schemas/parsing-draft.schema.json) or a JSON `error`. The Gemini model and the daily limits are `vars` in `wrangler.jsonc`; deleting `DAILY_PARSE_CAP` removes the service cap. Parsing stays off until both secrets are set: the Gemini API key from the Moddue Google account's AI Studio project, and the hash salt:

```powershell
npx wrangler secret put GEMINI_API_KEY
```

```powershell
npx wrangler secret put USAGE_HASH_SALT
```

For `npm run preview:worker`, put `GEMINI_API_KEY=<key>` and `USAGE_HASH_SALT=<any long random text>` in a `.dev.vars` file instead; Git ignores it. Local runs call the real Gemini API and use that key's daily requests, so use a key from a different project than production for testing.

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
