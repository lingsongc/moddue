# SQLite storage acceptance

M03 storage increment, 21 November 2026. This checklist covers the minimal task page and shared local storage, not the final task/sync schema, editor selection or full M03 acceptance. A pending operation is a saved change waiting for future sync; this increment does not connect to Drive.

## Acceptance checklist

| ID | Requirement | Evidence/status |
|---|---|---|
| A01 | Preserve Title, Save, validation and save feedback; preserve entered text after failure. | Passed: blank validation, Enter save, production error/input retention and inspected 320px layout. |
| A02 | Web and Android use SQLite through shared repositories and a small platform driver boundary. | Passed: actual browser worker/Wasm/OPFS assets and native Android save across activity relaunch on the final build; shared SQL and migrations inspected. |
| A03 | Task and pending change commit together or both roll back; report success after commit. | Real Node SQLite and browser OPFS rollback checks pass. |
| A04 | Exact records/pending changes survive browser reopening and Android force-stop/relaunch and reboot. | Passed: full browser-process restart with exact payload preservation. On the final build, `tests/androidSqliteLifecycle.mjs` kept exact task and pending-operation rows plus the UI count through offline force-stop/relaunch (new PID) and offline emulator reboot (new boot ID); network settings were restored. |
| A05 | Concurrent saves, including simultaneous startup/writes from two tabs, preserve all records. | Passed: shared queue tests, actual two-tab first startup/saves and integrated cross-tab counts. |
| A06 | Shared versioned upgrades preserve data; failed upgrades roll back changes/version; reject future schemas safely. | Real SQLite migration tests pass, including the version 1 → 2 upgrade that drops the unused `local_metadata` table and keeps saved tasks. |
| A07 | Unavailable/full storage fails visibly, keeps the entered title and never silently falls back to memory. | Passed: unsupported context, production error/input retention, actual SQLite size-limit rollback and the corrected reusable size-limit case with a successful small save after reopening. |
| A09 | Refresh affected local counts after committed changes, including another tab; no cloud requests. | Passed real two-tab refresh and post-commit notification tests. No Drive implementation exists. |
| A10 | Node tests, typecheck, production build, Android sync/build and focused device checks pass. | Passed on the final build (21 November 2026): `npm test` (42 Node tests), typecheck (app and tests), production build, `npm run android:sync` and `assembleDebug`. Browser check page 6/6 and two-tab startup/saves in headless Chrome 157 with cross-origin isolation. Android instrumentation 1/1 and the lifecycle check on Medium_Phone emulator, Android 17/API 37, WebView 157.0.8103.52. A temporary probe reloaded the WebView three times in the same app process: each reload started without a storage error, kept the count and accepted a new save. |

## Running checks

Use Node.js 24:

```sh
npm test
npm run typecheck
npm run build
```

The Node tests use real SQLite for database/repository rules. The native driver tests replace only the plugin boundary (connection reuse, leftover-transaction rollback, transaction commands) and do not establish device persistence. The web driver tests replace only the worker, to check that `BEGIN IMMEDIATE` is retried while another tab holds the write lock and that other failures are not retried. Node may print an experimental warning for its built-in SQLite module.

While Vite runs, open `/tests/taskRepository.browser.html` for actual browser storage checks. Browser SQLite uses worker/OPFS storage and needs the isolation headers configured in `vite.config.ts`; eventual hosting must also supply them. Browser offline cold startup is still separate work.

After `npm run android:sync`, build/install the debug APK. The existing Gradle instrumentation test checks the form/save/count across activity relaunch. A separate host-side check terminates the actual app process and reboots the connected emulator:

```sh
node tests/androidSqliteLifecycle.mjs --serial emulator-5554
```

Run this explicitly against a test emulator: it adds one task, temporarily disables Wi-Fi/mobile data, force-stops the app, reboots the emulator and restores the previous network settings. It verifies exact payloads without printing task text. Never use uninstall or clear-app-data as an upgrade/retention test.

## Limits

- Android evidence is one emulator image (Android 17/API 37): activity relaunch, offline force-stop/relaunch, offline reboot and in-process WebView reload on the final build. The reload probe is temporary, not a checked-in test, and does not show which reopen path (retrieve or create after the consistency check) the plugin took.
- Full-storage checks use a deterministic SQLite size limit or injected storage-boundary failure, not deliberate exhaustion of the user's disk.
- One emulator and one browser engine do not establish a supported platform matrix. Physical devices, Safari/Firefox, low-memory kills, abrupt termination during a write, real low-space conditions, native keyboards, Back/rotation, screen readers and APK-version upgrades require further acceptance work.
- Browser/OS storage clearing or app removal can erase local data. Android Auto Backup is disabled, so it does not restore the database either. Local SQLite and Drive sync are not independent backup guarantees.

## Documentation cleanup verification — 25 November 2026

After comment/documentation cleanup, `npm test` passed 42/42 and `npm run build` passed, including typecheck of app and tests. No browser/device checks were rerun for this cleanup; the browser/emulator results above remain dated 21 November evidence. Runtime source changes in this cleanup are comments only.
