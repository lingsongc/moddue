# SQLite storage acceptance

M03 storage increment, 21 November 2026. This checklist covers the minimal task page and shared local storage, not the final task/sync schema, editor selection or full M03 acceptance. A pending operation is a saved change waiting for future sync; this increment does not connect to Drive.

## Acceptance checklist

| ID | Requirement | Evidence/status |
|---|---|---|
| A01 | Preserve Title, Save, validation and save feedback; preserve entered text after failure. | Passed: blank validation, Enter save, production error/input retention and inspected 320px layout. |
| A02 | Web and Android use SQLite through shared repositories and a small platform adapter boundary. | Passed: actual browser worker/Wasm/OPFS assets and native Android save across activity relaunch (instrumentation, earlier SQLite build); shared SQL and migrations inspected. |
| A03 | Task and pending change commit together or both roll back; report success after commit. | Real Node SQLite and browser OPFS rollback checks pass. |
| A04 | Exact records/pending changes survive browser reopening and Android force-stop/relaunch and reboot. | Full browser-process restart with exact payload preservation passed. Android force-stop/reboot on the SQLite build is not yet verified. |
| A05 | Concurrent saves, including simultaneous startup/writes from two tabs, preserve all records. | Passed: shared queue tests, actual two-tab first startup/saves and integrated cross-tab counts. |
| A06 | Shared versioned upgrades preserve data; failed upgrades roll back changes/version; reject future schemas safely. | Real SQLite migration tests pass. |
| A07 | Unavailable/full storage fails visibly, keeps the entered title and never silently falls back to memory. | Passed: unsupported context, production error/input retention, actual SQLite size-limit rollback and the corrected reusable size-limit case with a successful small save after reopening. |
| A08 | Copy valid old IndexedDB tasks/pending changes once, preserve identities/content, retain the original and reject incomplete/conflicting data safely. | Passed Node validation/rollback checks and real browser copy/original-retention/import-once checks. An import failure is reported without blocking local saves and is retried on the next open. Native legacy-baseline preservation is not yet verified. |
| A09 | Refresh affected local counts after committed changes, including another tab; no cloud requests. | Passed real two-tab refresh and post-commit notification tests. No Drive implementation exists. |
| A10 | Node tests, typecheck, production build, Android sync/build and focused device checks pass. | `npm test` (53 Node tests), typecheck and production build pass after the review fixes. Android instrumentation 1/1 passed on an earlier build; the final native artifact has not been rebuilt or rechecked. |

## Running checks

Use Node.js 24:

```sh
npm test
npm run typecheck
npm run build
```

The Node tests use real SQLite for database/repository rules. The native adapter tests replace only the plugin boundary (connection reuse, leftover-transaction rollback, close retry) and do not establish device persistence. Node may print an experimental warning for its built-in SQLite module.

While Vite runs, open `/tests/taskRepository.browser.html` for actual browser storage checks. Browser SQLite uses worker/OPFS storage and needs the isolation headers configured in `vite.config.ts`; eventual hosting must also supply them. Browser offline cold startup is still separate work.

After `npm run android:sync`, build/install the debug APK. The existing Gradle instrumentation test checks the form/save/count across activity relaunch. A separate host-side check terminates the actual app process and reboots the connected emulator:

```sh
node tests/androidSqliteLifecycle.mjs --serial emulator-5554
```

Run this explicitly against a test emulator: it adds one task, temporarily disables Wi-Fi/mobile data, force-stops the app, reboots the emulator and restores the previous network settings. It verifies exact payloads without printing task text. Use `--baseline path.json` for a previously captured legacy snapshot containing `tasks` and `ops` arrays. Never use uninstall or clear-app-data as an upgrade/retention test.

## Limits

- Android evidence so far is the activity-relaunch instrumentation test on an earlier SQLite build. Force-stop/reboot persistence, native legacy-baseline preservation and connection reuse after a WebView reload are not yet verified on a device. Earlier IndexedDB results are not SQLite evidence.
- Full-storage checks use a deterministic SQLite size limit or injected storage-boundary failure, not deliberate exhaustion of the user's disk.
- One emulator and one browser engine do not establish a supported platform matrix. Physical devices, Safari/Firefox, low-memory kills, abrupt termination during a write, real low-space conditions, native keyboards, Back/rotation, screen readers and APK-version upgrades require further acceptance work.
- Browser/OS storage clearing or app removal can erase local data. Local SQLite and Drive sync are not independent backup guarantees.
