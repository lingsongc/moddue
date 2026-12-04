# Manual Drive task transport

Task-only controlled transport over the existing SQLite/Automerge save flow. Product account onboarding, cloud dataset selection/initialization, replacement, credential renewal and pruning are outside this increment. [Sync contracts](sync-contracts.md) and [CONFLICT.md](../CONFLICT.md) own the wider rules.

## Envelope and admission

[Task snapshot schema](task-snapshot.schema.json) describes version 1. Each immutable file contains one complete native Automerge 3.5.0 task history, application schema version 1, its sorted unique heads, dataset/generation/task identity, canonical base64 bytes, native byte length and SHA-256 digest of the decoded bytes. `publicationId` is the pre-generated Drive file ID. The account subject is local partition metadata, not task identity or a credential embedded in the envelope.

The runtime additionally checks exact keys, canonical base64, digest/length/heads, complete native history, domain values and conflict alternatives, immutable identity and accepted root compatibility. A digest detects corruption; it does not independently establish account authorization or document provenance.

Controlled-harness admission caps are **1 MiB native bytes**, **2 MiB UTF-8 envelope bytes** and **256 KiB projected TaskView JSON**, including alternatives and heads. Projected size is checked after native loading. These are not release limits or hard bounds on WASM decompression memory/time; hostile-input resource isolation and the supported release compatibility range remain open. Oversized local candidates remain pending. Oversized downloads or invalid UTF-8 retain a scoped remote-file recovery reference; bounded malformed/future payloads retain their original body. Nothing is truncated, pruned or deleted.

## Verified binding and sessions

The HTTP adapter verifies the access token's subject through Google's userinfo endpoint. A durable local binding is keyed by dataset/generation and fixes the verified account subject. It refuses a different account or a local workspace with different identity. Every runner receives a new session ID, fencing older sessions; disconnect invalidates its own session only. Before local transport transactions and after network responses, the runner checks this session and the active local scope.

An already dispatched request may finish in its original account after disconnect; its response cannot advance progress or acknowledge pending work in an inactive session. The immutable frozen publication permits verification on a later authorized retry. No general account switching or workspace replacement is implemented.

## Publication

1. Persist the exact envelope, native head token and pre-generated Drive ID in `drive_task_publications`, partitioned by account/dataset/generation. A unique task/head-token key prevents re-authoring one publication on retry.
2. Create an immutable JSON file in `appDataFolder`, marked by app properties for this protocol, dataset and generation. Each manual run makes at most one create attempt per frozen object; no blind mutation retry loop runs.
3. After success, timeout, ambiguous server failure or ID conflict, verify remote metadata, length and exact body against the frozen publication. A conflict by itself is not success. Other access/quota errors remain failures.
4. Commit the published marker and matching-token upload acknowledgement together. A newer pending candidate survives acknowledgement of an older snapshot. Local-save UI confirmations remain independent.

Google documents app-data-specific [generated IDs](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/generateIds) and [retry behaviour](https://developers.google.com/workspace/drive/api/guides/manage-uploads#pre-generated_ids).

## Discovery and application

Acquire and durably retain a starting Changes token before paginated listing. List matching immutable objects, then replay Changes from that baseline. Page item IDs, index and successor progress are stored in `drive_task_bindings.progress_json`. Each downloaded bounded body is staged in `drive_task_inbox` before decoding/application. A restart can reuse the staged body without downloading again.

For each item, one transaction applies its validated native state/read model or records durable classification, then advances the page index or successor cursor. Native store `receive` and `acknowledgeInTransaction` use the caller's SQL transaction; normal app save/merge APIs still own their transactions. SQL failures roll back application and progress, leaving the staged body replayable. Domain-incompatible roots are quarantined; local corruption or storage errors are not reclassified as bad remote data.

An accepted immutable file is deduplicated by its scoped Drive ID. Objects outside the binding are ignored. Unknown removal notifications never delete a task; known staged/accepted data is retained. A listed object that becomes unavailable is recorded for review. Rejected cursors stop with local data and pending work preserved; there is no automatic workspace reset or assumption of token expiry. General recovery from missing cloud history requires a later contract.

`receive` does not queue remote-only state for upload. If local pending work exists, its candidate is updated to include the merged history, preserving unsent edits. Local subscribers are notified after a changed remote commit, with callback failures isolated from committed data.

The runner uses a bounded work budget and reports whether another manual run is needed. Quarantine attention is counted durably across runs. Reaching a discovery boundary is not a claim that other devices cannot subsequently publish.

## Controlled harness

- The manual pages, authorization helper, Vite/Capacitor configuration, native bridge and harness instrumentation are kept locally under ignored `spikes/manual-drive/`. They are absent from a fresh checkout. The application and automated tests must build/run without this directory.
- When the local harness is present, its README owns the run instructions. `npm --prefix spikes/manual-drive run dev` serves `http://localhost:5173/spikes/manual-drive/index.html`; `run build` builds it. Its browser authorization helper has popup-compatible isolation headers; the main page retains the OPFS isolation headers. No root package script or TypeScript project includes the manual pages.
- Explicit fixture setup can assign dataset/generation 1 only to an empty, unbound test database named `drive-manual-<replica>`. It cannot retarget populated fixtures or the normal `moddue` database. Both clients use the same fixture dataset ID and different replica labels.
- Local capture uses the application's task repository, validation, native store and SQLite adapters. The displayed fingerprint hashes scoped SQL views and native heads for comparing fixtures; task contents and tokens are not logged.
- Google authorization is explicitly requested for each short-lived session. Browser grants stay in memory. Native grants use the installed SocialLogin plugin, clear its credential state and impose a five-minute harness lifetime. The native rejected-token bridge clears only a rejected access token; it does not renew tokens or revoke consent. [Plugin activity forwarding](https://capgo.app/docs/plugins/social-login/google/android/) and [Android token cache handling](https://developer.android.com/identity/authorization#clear-token-cache) describe these boundaries.
- `npm --prefix spikes/manual-drive run android:build` uses the ignored native overlay and local configuration, produces harness APKs and restores the ordinary native sources/assets. No harness callback, cache bridge, instrumentation or direct authentication dependency is required in the ordinary app's Android sources.
- Automated transport/snapshot/fixture regression tests stay in Git under `tests/sync/`, with reusable fixture setup and test admission caps under `tests/helpers/`. Transport APIs accept explicit limits; application source does not select test-only defaults.

Live authorization, cross-device exchange, revoked access and account isolation require separate recorded evidence. Passing fake-transport tests and native packaging are not live Google acceptance.
