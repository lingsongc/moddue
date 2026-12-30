# Moddue decision log

The technical decisions that shape how Moddue is built or how its data is kept, and why.

**What belongs here.** A choice that isn't obvious from the code, had a real alternative and would be costly to reverse. Leave out looks ([DESIGN](DESIGN.md)), behaviour ([PRODUCT](PRODUCT.md)), structure ([ARCHITECTURE](ARCHITECTURE.md)), versions (`package.json`), settings, and how a choice was implemented.

**Keeping it.** Each entry says what is true now. When a decision changes, rewrite its entry. A new decision takes the next number, and numbers are never reused. Other documents may link to an entry; code comments give the reason itself instead.

| Area | Decisions |
|---|---|
| Platforms | [1. Shared web codebase](#decision-1), [3. Capacitor for Android](#decision-3), [11. Separate web and app views](#decision-11), [12. Service worker for the web view](#decision-12), [14. Cloudflare Workers for hosting](#decision-14) |
| Interface | [2. React Aria for UI primitives](#decision-2) |
| Data and sync | [4. SQLite for local storage](#decision-4), [5. Local-first operation](#decision-5), [6. Google Drive for cloud sync](#decision-6), [7. Automerge for merging records](#decision-7), [10. Valibot for runtime validation](#decision-10), [13. TanStack Query for reading local data](#decision-13), [15. File contents outside the database](#decision-15) |
| Features | [8. Tiptap, Markdown and Yjs for notes](#decision-8), [9. Timetable import and image parsing](#decision-9), [16. EmbedPDF for PDFs](#decision-16) |
| Not decided yet | [Open decisions](#open-decisions) |

<a id="decision-1"></a>

## 1. Shared web codebase

**Context.** The first targets are the browser and Android ([PRODUCT](PRODUCT.md#platforms-and-audience)).

**Decision.** Build one TypeScript and React codebase with Vite. Both targets share components, domain rules, storage and sync, with thin adapters where the platforms differ.

**Consequences.**

- The web app has an origin of its own, `app.moddue.com`, apart from public pages on `moddue.com`. **This origin is permanent**, because a browser keeps local data with the origin it was saved on.
- The minimums are Chrome and Edge 140, Firefox 133 and Safari 18.2, and on Android version 7 with WebView 140. They are the first versions with built-in base64 and hex conversion for bytes, so the code uses current platform features with no fallbacks.
- iOS and Windows are possibilities to keep in mind. Supporting either needs a decision of its own.

<a id="decision-2"></a>

## 2. React Aria for UI primitives

**Context.** Components need accessible keyboard, focus and screen-reader behaviour, and Moddue's own look.

**Decision.** Build Moddue's components directly on React Aria Components, which supply behaviour without styling. Selecting, dragging and long lists use React Aria too.

**Alternatives.** A file-manager library for the Notes browser (rejected: these identify items by path, while Moddue's have IDs and may share a name).

**Consequences.** Using React Aria doesn't make the app accessible by itself; the [requirements](DESIGN.md#interaction-and-accessibility) still need checking. Touch selection depends on details of how the library handles a press, so check it on Android after every upgrade.

<a id="decision-3"></a>

## 3. Capacitor for Android

**Context.** Android needs native storage and sign-in, but not a second interface to maintain.

**Decision.** Package the app view with Capacitor. Native features plug in through adapters.

**Consequences.**

- The web files are inside the APK, so the app starts offline and an update means a new APK.
- The device's WebView must meet the same minimum as the browser. An older one is asked to update instead of showing a blank screen.
- Android's automatic backup is off. A restored old database could hold pending changes that conflict with the cloud.

<a id="decision-4"></a>

## 4. SQLite for local storage

**Context.** A record and its pending upload must be saved together or not at all, on both platforms.

**Decision.** Use SQLite everywhere: WebAssembly with the browser's private file storage on the web, and the native database on Android. Everything above a thin driver is shared.

**Consequences.**

- The web app must be served cross-origin isolated, which limits what can load in its pages ([setup](DEVELOPER_GUIDE.md#development)).
- If storage can't start, the app shows an error. It never falls back to memory, which would lose work silently.
- The database is the source for every screen. Don't keep a second changeable copy of the records.
- **Before the first release**, the schema is edited in place and development databases are reset. **From the first release**, each change is a numbered migration that keeps saved data, and a database newer than the app is refused, not overwritten.

<a id="decision-5"></a>

## 5. Local-first operation

**Context.** Students capture tasks and notes in lectures and on the move, often with a poor connection.

**Decision.** The app works fully without an account. Every save goes to the device first, and sync is optional and never blocks editing.

**Alternatives.** Saving through the network (rejected: a lost connection would lose work).

**Consequences.**

- Pending changes are kept durably and retried while the app is open. Syncing while it is closed isn't required.
- Saved on this device and synced are reported separately. An upload from here doesn't mean other devices are up to date.
- Neither local storage nor Drive sync is presented as a guaranteed backup.

<a id="decision-6"></a>

## 6. Google Drive for cloud sync

**Context.** Sync should cost nothing to run and keep each user's data their own.

**Decision.** Synced data lives in the hidden app folder of the user's own Google Drive. There is no Moddue database or file server to run, pay for or secure.

**Consequences.**

- Moddue can't read the user's other Drive files. Access is limited to its hidden folder, and to files the user saves from it or picks for it ([decision 15](#decision-15)).
- Drive only stores files; it merges nothing and has no transactions. Data is split into many files that never change, and Moddue owns the [protocol](schemas/sync-contracts.md) that makes this safe.
- Expired access pauses sync and never local use.
- **Sign-in is interim.** Access can't be renewed unattended on the web, so the user is sometimes asked to reconnect. Tokens are held in memory only, never logged and never put in an address. Sign-in sits behind one interface, so the production method replaces only that ([open decisions](#open-decisions)).

<a id="decision-7"></a>

## 7. Automerge for merging records

**Context.** Devices edit the same records offline, and their clocks can't be trusted.

**Decision.** Each structured record is one Automerge document. Automerge tracks the history of changes, merges them and keeps conflicting values. What the user sees in a conflict, and the rule that deletion wins, are Moddue's own ([CONFLICT](CONFLICT.md)).

**Alternatives.** Merge rules, version counters or clocks of our own (rejected: merging is the hardest part, and a tested library already does it).

**Consequences.** Automerge doesn't handle uploading, finding new files or keeping accounts apart, so Moddue still needs its own [sync contracts](schemas/sync-contracts.md). Data from an unknown version is kept, never overwritten.

<a id="decision-8"></a>

## 8. Tiptap, Markdown and Yjs for notes

**Context.** Notes need an approachable visual editor, optional raw Markdown, and merging of text edited offline on several devices.

**Decision.** Use Tiptap with its Markdown extension for editing, and Yjs for merging. MathLive edits an equation in place, and KaTeX draws the rest.

**Alternatives.**

- **Milkdown**, compared in a trial: about 20 kB smaller, but it needed custom code for maths and checkboxes, had a table bug that stopped devices from agreeing, and turned "Costs $5 and $10" into an equation.
- **Uploading only the edits** (rejected for now: one missing file would block that device's later edits). Each upload is a full copy instead, which also gives every device the note's version history. Small edit files with occasional full copies remain an option if space becomes a problem.
- **`node-diff3`** for applying Markdown edits (rejected: it reports conflicts, while a note needs small edits placed into live text).
- **Tiptap's mention extension** for files in text (rejected: it doesn't follow a file's name or state).

**Consequences.**

- Only formatting that survives the trip to Markdown and back is allowed.
- The editor drops content it doesn't know, even when only showing a note. Each note therefore carries a content version, and one from a newer app is shown only from a throwaway copy.
- KaTeX must stay on a version Tiptap's maths extension accepts.

<a id="decision-9"></a>

## 9. Timetable import and image parsing

**Context.** Entering a timetable by hand is slow, but running costs must be free or capped, never open-ended per use.

**Decision.**

- **NUS:** read a NUSMods share link through its public API. The data is exact, with no AI and no Moddue server.
- **Images:** a Moddue server sends the image to Gemini's free tier. It stores no images, results or account details.
- **Universities only:** Gemini's terms bar services likely to be used by under-18s, so image reading is offered only for university Handbooks, after the user confirms they are 18 or older. Polytechnics are left out because they have 17-year-old students.
- **Backup:** Claude Haiku on prepaid credit, if the free tier stops being enough.

**Alternatives.**

- Cloudflare's own models (rejected: on five real timetables the best read 16 of 96 classes fully right, and Gemini 71).
- Paid Gemini as the backup (rejected: paying doesn't lift the under-18 rule).
- Hosting a model (rejected: a GPU server costs more or starts slowly).

**Consequences.**

- Google may use and review what is sent, and the upload says so.
- Everything imported is an untrusted draft until the user has reviewed it.
- Test any model from the deployed server before relying on it, because providers refuse some regions.
- Anthropic requires extra safeguards for apps that serve under-18s. Meet them before offering Haiku to younger students.

<a id="decision-10"></a>

## 10. Valibot for runtime validation

**Context.** Stored records, synced files, imports and messages between tabs can't be trusted to match their types.

**Decision.** Check them with Valibot schemas, and derive the TypeScript types from those schemas.

**Consequences.** The check and the type can't drift apart. Valibot bundles only what is used and never evaluates code at run time, so it works under a strict content security policy. The [JSON schemas](schemas/README.md) document the record formats and the Valibot schemas enforce them, so a change updates both.

<a id="decision-11"></a>

## 11. Separate web and app views

**Context.** The browser and the Android app differ widely in navigation, pages and input.

**Decision.** Each has its own pages and navigation, and shares everything that isn't a screen. The build decides the view, never the window's width: a narrow browser window is a narrow web layout, not the app.

**Alternatives.**

- One set of pages for both (rejected: pages existed in one layout but not the other, and routing had to depend on width).
- Width rules in every stylesheet (rejected: they repeat the boundary and can't tell narrow web from the app).
- Only container queries (rejected: navigation and how a form opens depend on the view, not on space).

**Consequences.** A feature used in both views has a page in each. Shared code must not know which view draws it; a page passes it neutral options instead.

<a id="decision-12"></a>

## 12. Service worker for the web view

**Context.** The web view must reopen offline after the first visit ([decision 5](#decision-5)).

**Decision.** A service worker generated by Workbox keeps the built app on the device. A new version waits until the user reloads or every tab has closed.

**Alternatives.** A hand-written worker (rejected: it would repeat Workbox's file lists, clean-up and update handling).

**Consequences.** The page never reloads by itself, so an unsaved form is never lost, but a user can stay on an old version for a while.

<a id="decision-13"></a>

## 13. TanStack Query for reading local data

**Context.** Several screens show the same records, and all must update after a save, a sync or a change in another tab.

**Decision.** Repositories are the only way to the database. Screens read them through TanStack Query, and writes call the repositories directly.

**Alternatives.** TanStack DB (rejected: it would replace the repositories' own storage and sync).

**Consequences.**

- The data is on the device, so the library's network assumptions are turned off. Queries run offline, and only a change notice refreshes them.
- Each notice refreshes everything on screen, because lists depend on other kinds of record.
- Lists are filtered and sorted in memory. The database can take this over behind the same boundary if lists grow large.

<a id="decision-14"></a>

## 14. Cloudflare Workers for hosting

**Context.** The web view needs static hosting, and image parsing needs a small server that keeps a key secret.

**Decision.** One Cloudflare Worker on the free plan does both.

**Alternatives.** Google Cloud Run (needs a billing account), Vercel (its free plan is for non-commercial use) and Render (free services sleep when idle).

**Consequences.**

- The free plan stops at its limits instead of billing, so the only fixed cost is the domain.
- Each request gets very little processing time, so the app shrinks images before sending them.
- Parsing has no sign-in, so use is limited per device and per network, with a cap for the whole service. The limits share the free tier's daily requests fairly. Both kinds are needed: a campus network puts many students behind one address, and a device ID is easy to replace.
- Usage is counted under hashes that change daily, in one Durable Object, because the plan's key-value store is too slow to agree and limits writes.

<a id="decision-15"></a>

## 15. File contents outside the database

**Context.** Files can be large, and Android must hand them to other apps.

**Decision.** A file's details are a synced record, and its contents are an ordinary file in the app's private storage. In Drive, contents stay in the hidden folder with the records, and users move files to and from My Drive as explicit copies.

**Alternatives.**

- Contents inside SQLite (rejected: a large PDF grows by a third, passes through memory on every open, and Android would still need a copy on disk). Splitting it into pieces saves the memory but not the copy.
- A visible Moddue folder in My Drive (rejected: Moddue couldn't see files the user puts there without a restricted permission and a yearly paid security assessment, so it would look synced without being so. Changes made in Drive would also break the rule that contents never change).

**Consequences.**

- Contents and their record can't be saved in one transaction, so contents are written first, and leftovers that no record names are cleaned up later.
- Neither browsers nor Android trim an app's private storage, so Moddue manages its own cache under the [retention rules](CONFLICT.md#9-retention-and-cleanup-boundary).
- Google's file picker can't load in the web app's isolated pages, so it runs in a helper window.

<a id="decision-16"></a>

## 16. EmbedPDF for PDFs

**Context.** Students read and annotate PDFs offline, and annotations must sync between devices.

**Decision.** Use EmbedPDF without its interface; Moddue supplies its own. Annotations are Moddue's own synced records, and the library only shows them. Its data formats are never stored or synced, so it can be replaced.

**Alternatives.** `pdfjs-dist` with a drawing layer of our own (rejected: it would allow pen pressure, but selecting, moving, text boxes, undo and export would all be custom code).

**Consequences.**

- Pen strokes have one even width.
- The pen, highlighter and eraser are Moddue's own tools, because the library's change small handwriting and it has no eraser.
- Text boxes can't show Chinese, Japanese or Korean, whose fonts are too large to include.
- Scripts inside a PDF never run, and only web, email and same-document links can be followed.

## Open decisions

- **Production Google credentials:** persistent sign-in and automatic renewal on web and Android, replacing the interim sign-in in [decision 6](#decision-6). Decide during release preparation. The browser token model can't renew unattended; a server-assisted authorization-code flow is one candidate.
- **Generations and rebuilding:** how a device rebuilds its data from scratch, and how datasets switch generation during replacement, tested with several simulated devices. Decide together with the Replace choices; Merge stays within one generation.
- **Recovery storage:** how bin expiry and Empty bin are coordinated across devices, when sync history can be trimmed safely, and how bin copies are stored. Purging a file must delete its contents from Drive, because the hidden folder is the only place that space can be freed. The user-facing rules are decided in [CONFLICT](CONFLICT.md).
- **Backup format:** the file format, version label and checks for portable backups, and how attached files are included. What a backup contains is decided in [CONFLICT section 8](CONFLICT.md#8-connection-replacement-and-account-safeguards).
- **Study city:** the direction is SVG with ordinary HTML controls and no game engine, because the city is a modest scene that must stay lightweight. Confirm its performance on Android with representative artwork and scene size before committing. Growth, placement and reward rules stay apart from rendering, and records and progress sync, never pictures or animation. Still to define: the record and reward mechanics for convergent automatic growth and concurrent offline edits. Gameplay questions are in [PRODUCT](PRODUCT.md#study-city).
