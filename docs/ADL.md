# Moddue Architecture Decision Log (ADL)

Technical decisions for Moddue and the reasons behind them. Product behaviour is in [PRODUCT.md](PRODUCT.md); visual and interaction specifications are in [DESIGN.md](DESIGN.md). Record contracts are in [schemas](schemas/README.md) and [diagrams](diagrams/README.md).

A chosen technology may not be installed yet; check `package.json`. How the pieces fit together is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Index

- [ADL-001: Shared web codebase](#adl-001)
- [ADL-002: React Aria for UI primitives](#adl-002)
- [ADL-003: CSS Modules and design tokens](#adl-003)
- [ADL-004: Bundled icons and fonts](#adl-004)
- [ADL-005: Capacitor for Android](#adl-005)
- [ADL-006: SQLite for local storage](#adl-006)
- [ADL-007: Local-first operation](#adl-007)
- [ADL-008: Google Drive for cloud sync](#adl-008)
- [ADL-009: Sync and conflict rules](#adl-009)
- [ADL-010: Tiptap, Markdown and Yjs for notes](#adl-010)
- [ADL-011: Timetable import and image parsing](#adl-011)
- [ADL-012: Valibot for runtime validation](#adl-012)
- [ADL-013: Separate web and app views](#adl-013)
- [ADL-014: Service worker for the web view](#adl-014)
- [ADL-015: Repository queries through TanStack Query](#adl-015)
- [ADL-016: Study city rendering direction](#adl-016)
- [ADL-017: Cloudflare Workers for hosting](#adl-017)
- [ADL-018: File contents outside the database](#adl-018)
- [ADL-019: EmbedPDF for viewing and annotating PDFs](#adl-019)
- [Open decisions](#open-decisions)

<a id="adl-001"></a>

## ADL-001: Shared web codebase

**Decision:** Build one TypeScript + React codebase with Vite. The browser and the Android APK share its components, domain logic, storage and sync, with thin platform adapters where needed; each has its own view and build ([ADL-013](#adl-013)). Develop with Node.js 26 LTS and npm.

**Why:** The initial targets are the browser and Android ([PRODUCT.md](PRODUCT.md#platforms-and-audience)). One web codebase serves both, and the app view's static Vite output is what the Android wrapper bundles ([ADL-005](#adl-005)).

**Web addresses:** the web app has its own origin, `app.moddue.com`, so its local storage, service worker and security headers stay apart from the public pages on `moddue.com`, such as the landing and login pages. The app origin is permanent, because local data stays with the origin it was saved on. Pages use path routes (`app.moddue.com/calendar`), with Home at the root. The web host must serve `index.html` for any app path that isn't a file; Capacitor's local server already does this on Android. Both builds and the Vite servers use the root base path, so the web build works on the web host and the app build at Capacitor's root.

**Browser floor:** builds target Chrome and Edge 140, Firefox 133 and Safari 18.2, the first versions with native `Uint8Array` base64 and hex methods. The code uses current platform features directly, with no fallbacks for older engines.

iOS and Windows are design considerations only. Supporting them needs a separate decision.

<a id="adl-002"></a>

## ADL-002: React Aria for UI primitives

**Decision:** Build custom Moddue components directly on React Aria Components. Do not use shadcn/ui.

**Why:** React Aria provides accessible behaviour (keyboard interaction, focus management, ARIA semantics, dismissal and announcements) without imposing any styling, so every component can have Moddue's own visuals. Using React Aria does not by itself make the app accessible; [DESIGN.md](DESIGN.md#accessibility-and-input) lists the requirements that still need checking.

Date and time values use React Aria types with `@internationalized/date`.

**Selecting and dragging:** lists of folders, notes and files use React Aria's own selection and drag and drop, not a file-manager library: those identify items by path, while Moddue's have IDs and may share a name. `react-aria` is a direct dependency for `useDrop`, which makes single links drop targets, and stays on the version React Aria Components uses. Chrome on Android starts a drag just before React Aria's long press ends, which cancels it, so the list holds that drag back until something is selected; check touch selection when upgrading.

**Long lists:** the Notes list draws only the rows near the screen, through React Aria’s `Virtualizer`, which keeps its selection, keyboard and drag and drop. Moddue supplies the layout, because React Aria’s own list and grid layouts misplace drops once the page has scrolled and don’t match the tile sizes.

**Time wheels:** the time picker's popup uses `@ncdai/react-wheel-picker` (MIT), which React Aria has no equivalent for, pinned to an exact version. Moddue handles its mouse-wheel and arrow-key steps, because the library drops steps that arrive close together, and animates them through the library's `data-rwp` elements, so check both when upgrading. The library gives the wheels no ARIA semantics; the time field carries them.

**Gestures:** swipes use `@use-gesture/react` (MIT), pinned to an exact version, behind Moddue's own hooks. Vertical swipes use `useVerticalSwipe`; task card swipes follow the same approach. The library sees touches before React Aria's buttons do, so a swipe can start on a date or a task card; React Aria's buttons stop those events, so a parent's `useMove` never receives them. Once a swipe starts, the hook takes over the touch, and React Aria cancels the press it had begun. Moddue owns the rules for how far or fast a swipe must go, and the animation. The library's last release was March 2024, so check it against each React and Android WebView upgrade; the hooks keep it replaceable. React Aria's `useMove`, react-swipeable (small and maintained) and motion (the largest download) were considered.

<a id="adl-003"></a>

## ADL-003: CSS Modules and design tokens

**Decision:** Each component has a colocated CSS Module. Colours, typography and other shared values are CSS custom properties in `src/shared/theme.css` and `src/shared/fonts.css`. Global CSS is limited to tokens, font declarations and document defaults.

**Why:** CSS Modules scope class names without a runtime styling library. Custom properties defined on the root also reach overlays that React Aria portals into `document.body`, so popovers and dialogs share the same theme. Components refer to colours by role token, never by hex value.

<a id="adl-004"></a>

## ADL-004: Bundled icons and fonts

**Decision:** Use Keyline icons (`@keyline-icons/react`), imported directly where they are used, with its fill set (`@keyline-icons/react/fill`) for filled variants. Bundle Google Sans and Urbanist through `@fontsource-variable/google-sans` and `@fontsource-variable/urbanist`.

**Why:** The app must work offline, so fonts load from the bundle rather than a CDN. Both font packages include their SIL Open Font Licence. Each view's `main.tsx` (`src/web`, `src/app`) loads the fonts and theme before mounting it. Icon usage and sizes are in [DESIGN.md](DESIGN.md#icons).

<a id="adl-005"></a>

## ADL-005: Capacitor for Android

**Decision:** Package the Android APK with Capacitor 8.6.2. The native project is generated under `android/` and bundles the app view's Vite output from `dist/app/` ([ADL-013](#adl-013)).

**Why:** Capacitor runs the same React/Vite web code inside a native shell. Native plugins (SQLite, Google sign-in) plug in through adapters, without a separate native UI codebase.

**Details:**

- The APK contains the web assets, so it starts offline and needs no dev server. Builds need Java 21 and Android SDK platform 36.
- Native Google sign-in uses `@capgo/capacitor-social-login` 8.7.13, configured for Google only. `capacitor.config.ts` sets `loggingBehavior: 'none'` so OAuth responses are never copied into WebView logs.
- The minimum is Android 7.0 (API 24) with an Android System WebView of version 140 or newer, matching the browser floor in [ADL-001](#adl-001). An older WebView gets Capacitor's prompt to update it instead of a blank screen.
- Android Auto Backup is disabled. Reinstalling the app or moving to a new phone never restores an old database whose pending changes could conflict with the cloud.

<a id="adl-006"></a>

## ADL-006: SQLite for local storage

**Decision:** Use SQLite on both platforms:

- Web: `@sqlite.org/sqlite-wasm` 3.54.1-build1 in a worker, persisted to OPFS.
- Android: `@capacitor-community/sqlite` 8.1.1.

Repositories, transactions and migrations are shared code above a thin driver adapter.

**Why:** SQLite gives real transactions and versioned migrations, and the same engine and schema run on both platforms. Transactions let a record change and its pending sync operation commit atomically ([ADL-009](#adl-009)).

**Consequences:**

- OPFS storage only works when the web app is served with cross-origin isolation headers (listed in the README). The Vite servers send them; the web host must too.
- If storage can't start, the app shows an error. It never falls back to in-memory storage, which would silently lose work.
- The local database is the normal data source for screens. Do not keep a second mutable global copy of every record without a demonstrated need.
- **Before the first public release**, the schema stays at version 1 and is edited in place. Reset local development databases after changing it; an old database at the same version is not upgraded or cleaned up. The local database is named `moddue`.
- **From the first release on**, every schema change is a new numbered migration that preserves saved data and rolls back on failure. A database newer than the app supports is refused rather than overwritten.

<a id="adl-007"></a>

## ADL-007: Local-first operation

**Decision:** The app works fully without a Google account. Every save goes to local storage first; cloud sync is optional and never blocks editing.

- Keep editing enabled while offline. An ordinary save never waits for a cloud request.
- Queue changes durably and retry while the app is open, foregrounded or reconnected. Sync while the app is closed is not required.
- Report local-save state and sync state separately. A successful upload from this device does not mean every device is up to date.
- Browser and device storage can be cleared or fill up. Do not present local storage or Drive sync as a guaranteed backup.

**Why:** Students need to capture tasks and notes in lectures and on the move, often with poor connectivity. Requiring the network for a save would lose work.

<a id="adl-008"></a>

## ADL-008: Google Drive for cloud sync

**Decision:** Cloud data and files are stored in the user's own Google Drive. Connecting Google is optional and enables sync across devices.

**Why:**

- Drive is free for users, and each user's data stays in their own Google account.
- There is no backend database or file server for the developer to run, pay for or secure.

**Rules:**

- Data lives in the hidden app-data folder (`drive.appdata` scope), so the app never reads the user's other Drive files. Sign-in also requests `openid`, `email` and `drive.file`, which covers only the copies a user saves to or picks from My Drive ([ADL-018](#adl-018)). Sync doesn't need `drive.file`: when Google reports missing consent, silent renewal tries again without it. File access can be asked for again at any time by repeating the sign-in request for the same account.
- Data is split across multiple Drive files, not one all-data JSON file ([sync contracts](schemas/sync-contracts.md#7-drive-publication-outline)). Splitting files alone does not make concurrent writes safe; validate the sync protocol before expanding features.
- Account separation, replacement and disconnect follow [CONFLICT.md section 8](CONFLICT.md#8-connection-replacement-and-account-safeguards).
- Remember the connected account across restarts. The app opens the local workspace without waiting for Google and does not ask for sign-in on every launch. Expired access pauses sync, not local use: pending work is kept and access is renewed when online, and the user is asked to reconnect only when they must act.
- A create may commit even when its reply is lost. Record snapshots are retried as new files, because a duplicate record version merges as a no-op; dataset claims and attachments are never retried blindly and reuse an ID chosen in advance instead, since a duplicate claim or file would matter.

**Interim sign-in:** until the production renewal method is chosen, the app signs in with Google's browser token flow on the web and the installed sign-in plugin on Android. Access tokens are short-lived and are not renewed unattended. The connected account and its dataset binding are remembered locally; when access expires, sync pauses and the app offers Reconnect while local use continues. Tokens stay in memory and are never logged or stored in URLs. On Android, the app also asks Google for a fresh token silently, without showing any screen, when it opens and when access expires; it shows Reconnect only if that fails. Sign-in sits behind a credentials interface so the production method replaces only that implementation. On the web, sign-in runs in a helper page that is not cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin-allow-popups`, no COEP) and passes the token back to the app over a same-origin BroadcastChannel; hosting must serve that one page with those headers.

**Feasibility:** a spike (kept locally in `spikes/drive/`) proved the basic transport: Google sign-in, app-data upload/download, listing and Changes discovery with pagination. On Android it also covered revoked access and isolation between two accounts. It does not prove the sync protocol itself.

<a id="adl-009"></a>

## ADL-009: Sync and conflict rules

**Decision:**

- **Merging:** use Automerge for structured records, starting with one document per task. Automerge tracks the history of every change, merges edits from different devices and keeps conflicting values, so Moddue needs no merge logic, version counters or clocks of its own. Use its core API with the existing database wrapper; no paid adapter or extra framework.
- **Storage and transport:** SQLite stays the local database and Drive's hidden app-data folder stays the optional transport. Save the Automerge document, its query row, the pending upload and the save receipt in one transaction. Never upload the whole database as routine sync.
- **Conflict and recovery rules:** decided in [CONFLICT.md](CONFLICT.md), including the one small rule that makes deletion win. Device clock time is only shown to the user; it never decides which change wins.
- **Versions:** keep data from unknown or unsupported versions instead of overwriting good data. The task record's version is separate from Automerge's file format. Decide supported versions and migration rules before release.

**Why:** Automerge replaces the hardest part, merging, with a tested library, while keeping SQLite and Drive. SQLite still gives transactions and queries. Drive still needs Moddue's own rules for uploading, finding new files and protecting accounts; a merge library doesn't provide those.

**Drive sync:** each record version (a task, event, Handbook, module, timetable or slot) is uploaded as a file that never changes afterwards, so devices can't overwrite each other's copies; new files are found through Drive's change list. Details are in the [sync contracts](schemas/sync-contracts.md) and the [record transport contract](schemas/drive-transport.md). Snapshot files and comparisons of sync values use RFC 8785 canonical JSON (`canonicalize` 5.1.0), so equal values always have identical bytes on every device and in any future export. Child records name their parent (for example `Slot.timetableId`). Note text follows ADL-010.

<a id="adl-010"></a>

## ADL-010: Tiptap, Markdown and Yjs for notes

**Decision:** Notes use Tiptap 3 with `@tiptap/markdown` for visual editing and Markdown round-tripping, and Yjs for collaborative merging.

**Why:**

- Tiptap gives an approachable visual editor, and its Markdown extension supports optional raw Markdown editing.
- Yjs is a proven CRDT. Offline edits to the same note from several devices merge automatically instead of overwriting each other.
- **Tiptap over Milkdown:** both were compared in a feasibility spike. Tiptap passed every round-trip, merge, security and keyboard check with less glue code. Its maths, checklist and image support come from existing extensions, and it drops raw HTML instead of storing it. Milkdown's bundle was about 20 kB gzip smaller, but it:
  - needed custom maths and checkbox code;
  - had a cross-device table-attribute bug that stopped documents from converging;
  - turned "Costs $5 and $10" into an equation, which is fixable only at the parser level.

**Constraints:**

- Allow only formatting that survives the visual-to-Markdown round trip. Markdown follows CommonMark with GFM tables and task lists, plus `$…$`/`$$…$$` maths.
- Conversion and recovery safeguards follow the [note recovery contract](CONFLICT.md#7-notes-and-files).
- Note bodies are stored separately from note metadata ([data model rules](schemas/README.md#content-references)). Pasted images become attachments referenced as `attachment:<id>`, never inline base64.
- Revision triggers and garbage-collection policy are owned by the [note recovery contract](CONFLICT.md#7-notes-and-files).
- **Storage and sending:** each note's text is one Yjs document, stored in SQLite as updates. Each upload to Drive is a new, never-changed file holding the note's full text, so a lost, late or repeated file does no harm. With edits-only files, one missing file would block that device's later edits. Small edit files plus occasional full copies are an option if Drive space or upload size becomes a problem.
- **History:** the uploaded files are the note's version history on every device, so no separate history is stored.
- **Markdown source mode** compares top-level blocks with the live document and applies each change to it, with word-level replacements for plain paragraphs. A copy is kept when a block also changed on another device.
- **Comparing text:** `diff` (BSD-3-Clause), pinned to an exact version, finds what changed between two versions of a note's blocks or a paragraph's words. No length limit is set, so edits at both ends of a long paragraph don't replace another device's edit between them. Combining the two sets of changes is Moddue's own, because `node-diff3` reports conflicts, while a note needs small edits placed in the live text, with this device's words winning where both changed the same ones.
- **Unknown content:** rendering a Yjs document removes any node the editor's schema doesn't have, even in a read-only editor. Every note carries a content version, and a note newer than the app is shown only from a throwaway copy.
- KaTeX stays on a version `@tiptap/extension-mathematics` accepts.
- **Files in the text** are Moddue's own inline node holding the attachment ID and the name it had when added. `@tiptap/suggestion` (MIT) finds the typed `@` and places the list; the mention extension isn't used, because its nodes don't follow a file's name or state.
- **Equation editing:** MathLive (MIT) edits one equation at a time, in its place; KaTeX draws all the others. MathLive loads on the first edit, uses the KaTeX fonts, and never gets a source with link, class, style, data or definition commands.

**Implementation notes from the spike:**

- **Extensions:** `StarterKit` (with `underline: false` and `undoRedo: false`, because Yjs undo is used instead), `Markdown`, `TableKit` (`resizable: false`), `TaskList`, `TaskItem` (`nested: true`), `Image` (`allowBase64: false`, plus a node view that resolves attachment references), `BlockMath` with KaTeX, and `Collaboration`. Pasted and dropped files are handled by the editor's own paste and drop events.
- **Yjs initial render:** the binding renders its first state on a timer, so edits made immediately after creating the editor can be overwritten.
- **Inline maths:** replace `InlineMath`'s tokenizer with the Pandoc rule `/^\$(?![\s$])((?:\\\$|[^$])*?[^\s\\])\$(?![\d$])/`, so `$5 and $10` stays text.
- **Escaping `$`:** when writing Markdown, escape a `$` as `\$` only where it would otherwise start or end maths. Round-trip tests must cover:
  - `$x$` typed in the visual editor;
  - `$10`, `$5 and $10` and `$5,$10`;
  - `\$x\$` typed in Markdown;
  - `$E = mc^2$` becoming an equation and back.
- **Data URLs:** `allowBase64: false` covers only HTML paste. A small ProseMirror plugin must also strip `data:` images from pasted slices and from every transaction, which covers Markdown import.
- **Android input:** Gboard works in the app WebView, with the typing line above the keyboard. MathLive asks for no device keyboard, so the equation field sets its input's `inputmode` itself. ProseMirror ends an Android composition after five seconds without a key, which would leave a half-typed Pinyin word as letters, so the note editor stops that timer. Still to check on a phone: Samsung Keyboard and screen readers.

<a id="adl-011"></a>

## ADL-011: Timetable import and image parsing

**Decision:**

- **NUS timetables:** import a NUSMods share link. The app reads each class's day, time, venue and teaching weeks from NUSMods' public API directly, with no AI and no Moddue server. It also reads each module's final exam date and length for the Handbook's semester and saves them as exam tasks. When an NUS Handbook is set up, the app also reads the semester's Week 1 Monday from NUSMods' published academic calendar, a public file in its repository, once to prefill the dates; the app's own calculation is used when that is unavailable.
- **Timetable images:** the app sends the image to the hosting Worker ([ADL-017](#adl-017)), which parses it with Gemini 3.5 Flash on the Gemini API's free tier, using a key from a Google AI Studio project owned by the Moddue Google account and kept apart from the Drive sign-in project. The server validates requests, enforces size and usage limits ([ADL-017](#adl-017)), is independent of Drive sync and never stores images, results or account details. The model is a Worker setting.
- **University only:** Gemini's terms bar services likely to be used by under-18s, so image parsing is offered for university Handbooks only, after a once-per-device confirmation that the user is 18 or older. Polytechnic is excluded because its students include 17-year-olds. The Worker refuses other levels; their instructions stay in the code.
- **Level-aware reading:** each request names the Handbook's education level and, for universities and polytechnics, its school, as values from fixed lists; the Worker refuses any other value and never puts free text into the model's instructions. The instructions differ by level: module codes at university and polytechnic, subject names at JC and secondary school, and each level's own class types. The app view calls the hosted site's address, because the Android app has no server of its own.
- **Backup model:** Claude Haiku 5.5, used if Gemini's free tier stops being enough or acceptable. It is paid from prepaid credit with auto-reload off, and its API key is a Worker secret. No key is distributed in the app. Paid parsing goes to Haiku rather than paid Gemini, because paying does not lift Gemini's under-18 rule.

**Why:** running costs must be free or capped, never open-ended per use. A share link gives exact data at no cost. On five real timetable screenshots, Gemini 3.5 Flash read 71 of 96 classes fully right and every university case well; the Workers AI models tested (Llama 4 Scout, Gemma 4 26B, Qwen 3.8 27B) read at most 16, often timed out on Cloudflare's side, and the free plan does not offer stronger ones. The free tier costs nothing and stops at its daily limit instead of billing. In exchange, Google may use and review what is sent, which the upload tells the user. Haiku is cheap, and prepaid credit caps what it can spend. Hosting an own model needs a GPU server, which costs more or starts slowly.

**Constraints:**

- Treat model output and NUSMods responses as untrusted. Validate them, and let the user review and correct them before saving.
- Imports and parsing results are review drafts, separate from canonical records. Importing a parsed image matches modules to the Handbook's own by code (or by title at secondary school and JC) and skips classes already there, so retries never duplicate modules or classes. The device keeps a parsed image's result until it is saved or discarded.
- Before relying on either model, test it from the deployed Worker on real timetable screenshots. Providers refuse some regions, and a Worker's outbound calls can leave from one.
- Anthropic requires extra safeguards for apps that serve under-18s. Meet them before offering Haiku parsing to secondary school, JC or polytechnic students.
- Gemini's free tier allows 20 requests a day per project, counted from midnight Pacific time. Evals and local testing use a key from a different project, so they don't use production's requests.

<a id="adl-012"></a>

## ADL-012: Valibot for runtime validation

**Decision:** Validate untrusted data with Valibot 1.6.0 schemas written in TypeScript: user input, stored records read back, synced documents, Drive snapshot files and cross-tab messages. Record types such as `TaskRecord` are inferred from these schemas rather than declared separately.

**Why:** One definition gives both the runtime check and the TypeScript type, so they can't drift apart. Valibot only bundles the checks a schema uses, needs no code generation and doesn't evaluate code at runtime, so it works under a strict content security policy. Rules that need domain logic, such as a deadline's instant matching its entered local time, run as checks inside the schema.

**Consequences:** the JSON files in [schemas](schemas/README.md) document the record contracts; the Valibot schemas in `src` enforce them. A contract change updates both.

<a id="adl-013"></a>

## ADL-013: Separate web and app views

**Decision:** The browser and the Android app have separate views from one codebase:

- `src/web` is the web view, used by every browser at every width, phone browsers included.
- `src/app` is the app view, the only one the Android app bundles.
- `src/shared` holds everything that isn't a screen. That covers components that adapt to any width (form fields, buttons, dialogs, icons), the theme, the local storage and sync engines, and each feature's domain rules, data access and hooks.

Pages, navigation shells and page-level layouts belong to one view and are never shared. `web` and `app` may import from `shared` but never from each other, and `shared` never imports either; an automated check enforces this. Each view has its own HTML entry and build output, `dist/web/` and `dist/app/`. The view is fixed by the build, not by window width: a narrow browser window uses the web view's own narrow layout, never the app view.

**Why:** the two views differ widely. The app has touch navigation (a bottom bar, or a rail in wide windows) and a More page; the web has a sidebar with an Account page. Home shares one widget layout across both, but the app arranges it with long-press and widget menus while the web uses drag handles. Keeping both in one page tree made pages exist in one layout but not the other, and needed width-based routing between them. Separate trees keep each view's pages and addresses self-contained, while data, validation and sync stay in one place.

**Consequences:** a feature used in both views has a page in each, and a page change applies to one view only. Shared code must not depend on which view renders it.

**Layouts:** each view has a narrow and a wide layout ([DESIGN](DESIGN.md#layouts)), split at one window-width boundary held by a shared hook in `src/shared/shell`. Each shell names its layout (`web`, `narrow-web`, `app` or `wide-app`), sets it as `data-layout` on its root and passes it to its own pages. Shared components never receive a layout name; a page passes them view-neutral options instead, such as a stepper orientation. Columns inside a component use container queries on the component's own width. The app view marks its document `data-touch-first`, and shared controls read it to always enlarge touch targets; it names an input mode, not a view. No other CSS or code queries the window width. Shared media queries in every file were rejected because the boundary would be copied into each file and could not tell narrow web from app; container queries alone were rejected because navigation and how the Add form opens are view decisions, not space decisions.

<a id="adl-014"></a>

## ADL-014: Service worker for the web view

**Decision:** The web view registers a service worker built by `vite-plugin-pwa` 2.0.0 with Workbox 7.4.1 (both MIT). At build time it lists every file of `dist/web/` except the sign-in helper; after the first visit the browser keeps them and serves the app from that copy, online or offline, with page addresses falling back to `index.html`. The app view has none, because the Android app bundles its files ([ADL-005](#adl-005)).

- **Updates:** a new version downloads in the background and waits. The page then shows "A new version is ready" with Reload ([DESIGN](DESIGN.md), beside the setup warning); otherwise it takes over once every tab of the app has closed. It never reloads a page by itself, so an unsaved form is never lost.
- **SQLite's worker:** SQLite starts its OPFS worker with a `?vfs=` parameter that the worker reads from its own address, so that file is also kept under each address it is started with. Kept files keep their cross-origin isolation headers.
- **Development:** the dev server registers no service worker; `npm run build` and `npm run preview` do.

**Why:** the web view must reopen offline after the first load ([ADL-007](#adl-007)). Workbox handles file lists, cache clean-up and update waiting, which a hand-written worker would have to repeat.

<a id="adl-015"></a>

## ADL-015: Repository queries through TanStack Query

**Decision:** Repositories provide typed list and detail queries, including linked records, and stay the only way to the database. Screens read them through `@tanstack/react-query` (MIT), pinned to an exact version and wrapped in the shared `useLocalQuery` hook, which exposes loading, loaded and failed states with retry. Writes call the repositories directly. Task filtering and sorting run in memory over the loaded list.

The data is on the device, so the client differs from TanStack Query's defaults:

- `networkMode` is `'always'`; by default queries wait for a connection, which would leave the app empty offline.
- Loaded data never expires by itself. Repository change notifications, from local saves, sync and other tabs, are the only thing that refreshes it, and each one refreshes every query on screen, because lists depend on other kinds of record.
- A load still running when a change arrives starts again, so the change is never missed.
- Failed loads aren't retried automatically; the screen offers Retry.

**Why:** Screens showing the same data share one load, and returning to a page shows its data at once while keeping the repositories' database and validation boundaries. Local filtering makes tab and control changes immediate; database-side filtering and pagination can be added behind the same boundary if list sizes require them. TanStack DB would replace the repositories' own storage and sync, which Moddue doesn't need.

<a id="adl-016"></a>

## ADL-016: Study city rendering direction

**Direction:** Plan around the existing React and TypeScript stack, with SVG for the city scene and HTML/CSS for its controls, without adding a game engine. Confirm this approach with a representative scene on Android before committing to the renderer during implementation.

**Why:** The [study city](PRODUCT.md#study-city) is a modest interactive scene with building placement and light animation. SVG offers scalable graphics and element-level interaction, while ordinary app controls preserve visual consistency. The feature must remain lightweight.

**Constraints:** Keep growth, placement and reward rules separate from rendering. Sync city records and progression, not rendered images or animation state. Automatic growth must converge across devices rather than independently generate different cities. The record format and concurrent offline rules require design before implementation; selecting a renderer does not settle them.

<a id="adl-017"></a>

## ADL-017: Cloudflare Workers for hosting

**Decision:** One Cloudflare Worker on the Free plan serves the built web view at `app.moddue.com` ([ADL-001](#adl-001)) as static assets and handles the timetable parsing request ([ADL-011](#adl-011)). The domain is registered with Cloudflare.

**Why:** it has no long spin-up after idle periods, static files are free, and the Free plan stops at its limits instead of billing, so the only fixed cost is the domain. Google Cloud Run needs a billing account, Vercel's free plan is for non-commercial use only, and free Render services sleep when idle.

**Constraints:**

- Send the cross-origin isolation headers SQLite needs ([ADL-006](#adl-006)), except on the sign-in helper, which needs its own headers ([ADL-008](#adl-008)).
- Serve the sign-in helper at `/connect.html` itself. Workers redirect `.html` addresses by default.
- The Android app calls the parsing request from another origin, so the Worker must allow it.
- The Free plan allows 10 ms of CPU for each request, so the app shrinks images before sending them.

**Parsing limits:**

- **Image:** the app sends one JPEG with its long edge at most 1,600 px. The Worker refuses anything that isn't a JPEG or is over 1 MB.
- **Per person:** without sign-in, a person is counted by a random device ID the app keeps and by IP address: 5 parses per device and 20 per IP each UTC day. Both are needed: shared school and campus networks put many students behind one IP, and a device ID alone is easy to replace.
- **Service cap:** parsing stops for everyone after a set number of parses in the day, kept just under the Gemini free tier's 20 requests a day so users see the limit message rather than a failure. It is a Worker setting and can be removed. Gemini's own day starts at midnight Pacific time, not UTC, so its quota can still run out first; the Worker then reports the same limit.
- **What counts:** every request that reaches the model, including ones whose output fails validation. Requests refused beforehand don't count.
- **Storage:** one Durable Object keeps the day's counts under salted hashes of the device ID and IP, which change each day, and deletes them at 00:00 UTC. The salt is a Worker secret.
- **Why:** Gemini's free tier already caps total cost, so these limits share its daily requests fairly rather than protect spending. A Durable Object gives one consistent count across Worker instances on the Free plan, where KV's daily write limit and delayed consistency don't fit.

<a id="adl-018"></a>

## ADL-018: File contents outside the database

**Decision:** A file's details are synced records in the shared record tables, and its contents are kept on the device outside SQLite: in an `attachments` folder in the browser's private file storage (OPFS) on the web, and in the app's private data folder through `@capacitor/filesystem` (MIT) on Android. PDFs open in Moddue's viewer ([ADL-019](#adl-019)); the original can also be opened in another app through `@capacitor-community/file-opener` (MIT) on Android, or in the browser's own viewer on the web. Both plugins are pinned to exact versions.

**Why:** a 50 MB PDF stored in SQLite as base64 text grows to about 67 MB and passes through memory on every open, and Android would still need a copy on disk to hand to a PDF viewer. Splitting it into pieces inside SQLite saves the memory but adds custom code and still needs that copy. Keeping contents as files makes opening fast, lets Android open the stored file directly, and makes freeing a download a matter of deleting the copy.

**In Drive:** contents stay in the hidden app-data folder with the records. Users move files between Moddue and My Drive by explicit copies: Save to Google Drive makes an ordinary file in My Drive that Moddue never touches again, with a PDF's annotations drawn in and another file when they have changed, and Add from Google Drive copies a file chosen in Google's file picker into Moddue. Both use `drive.file`, which covers only files Moddue creates or the user picks and needs no security assessment. On the web, Google Picker runs in a helper window (`pick.html`), because it can't load in the app's cross-origin isolated pages; the window gets the access token over a private channel, never in its address. On Android, Google Play services shows its own picker. A visible Moddue folder holding the real contents was rejected: `drive.file` can't see files users put into it in Drive, even their names, and seeing them needs a restricted scope with a yearly paid security assessment, so the folder would look synced without being so; files changed, renamed or deleted in Drive would also break the rule that stored contents never change.

**Constraints:**

- Contents are saved before the records, under a new content reference; `attachment_contents` records, in the same transaction as the records, which contents are on the device. If that transaction fails, the contents are removed only when the row is missing, because a commit whose reply was lost must keep them.
- Contents no file names are removed the first time files are listed after the app opens, except those written in the last hour, which may belong to an add still running in another tab. Contents a deleted file names are kept ([CONFLICT §9](CONFLICT.md#9-retention-and-cleanup-boundary)).
- The SHA-256 hash is computed once, when a file is added. Opening checks the stored size against the record, so a large file is never read just to open it.
- On the web, contents are written by a worker through synchronous access handles, in 1 MiB pieces; Android writes them in 1 MiB base64 pieces, so a large file never crosses the native bridge as one string.
- The viewer reads a PDF's bytes whole into memory: from the stored file on the web, and through the web view's address for the file on Android, so they don't cross the native bridge.
- On the web, a PDF opened outside Moddue uses a tab the press opens at once, filled in when the contents are ready, because a tab opened later is blocked as a popup; if the tab is blocked anyway, the PDF downloads under its name.
- Contents travel through Drive as separate, never-changed files in the app folder, found by tag rather than by a Drive ID in the synced records, with resumable uploads and downloads ([file contents](schemas/drive-transport.md#file-contents)).
- On Android, `@capacitor/network` (MIT, pinned) tells Wi‑Fi from mobile data for the File transfers setting. The web can't tell them apart reliably and treats any connection as allowed.
- Downloaded contents are a cache Moddue trims itself, because neither browsers nor Android trim an app's private storage. Available offline marks are device preferences, per dataset and generation, and never sync. What may be cleared is decided in [CONFLICT §9](CONFLICT.md#9-retention-and-cleanup-boundary). Trimming runs when the app opens, after each download and when offline access is removed, one trim at a time; clearing deletes the device row first, checking that the copy is still clearable and unopened since it was chosen, and only then the contents. Downloads and clearing take a lock per stored file, so they never write the same contents at once.
- Background downloads for available-offline files run in the sync run after uploads have nothing more to send, with their own 32 MiB per run.

<a id="adl-019"></a>

## ADL-019: EmbedPDF for viewing and annotating PDFs

**Decision:** Moddue shows and annotates PDFs with EmbedPDF 3 (Apache-2.0), through its headless React packages `@embedpdf/react` and `@embedpdf/engine`, pinned to exact versions. Moddue supplies its own toolbar and interface.

**Why:** it includes the text markup, text boxes, selection, undo and export that Moddue needs, works offline from files in the app, and can apply another device's changes to an open PDF without adding them to the user's undo. `pdfjs-dist` with Moddue's own drawing layer would allow pen pressure, but selecting, moving, text boxes, undo and export would all be custom code.

**Constraints:**

- Annotations are Moddue's own synced records, and the library is only a view of them. Its data formats are never stored or synced, so it can be replaced.
- Pen strokes have one even width: the library doesn't support pen pressure.
- The pen, highlighter and eraser are Moddue's own tools, added through the library's tool interface; finished drawings are ordinary library annotations. Moddue also draws the finished ink on screen, because the library refits it with curves of its own that change small handwriting. The library's pen selects and moves ink it lands on, drops dots, and can't drop one cancelled stroke, and it has no eraser.
- The library ignores a pen while a finger or palm is down, so Moddue cancels those touches before the library sees the pen.
- The permissions Moddue sets to protect a PDF's existing annotations override the file's own rules, so the file is asked first whether it allows annotations.
- Annotation text boxes cover Latin, Hebrew and Arabic. Fonts for Chinese, Japanese and Korean are left out because of their size (4.5 to 8.3 MB each).
- Scripts inside a PDF never run. Only links to `http`, `https` and `mailto` addresses and to places in the same PDF can be followed; the library alone would also allow phone numbers.
- The library stops presses over the pages before React sees them, so Moddue's buttons there are drawn through a portal.

## Open decisions
- **Production Google credentials:** persistent sign-in and automatic renewal on web and Android, replacing the interim sign-in in ADL-008. Decide during release preparation. The browser token model can't renew unattended; a server-assisted authorization-code flow is one candidate.
- **Generations and rebuilding:** how a device rebuilds its data from scratch, and how datasets switch generation during replacement, tested with several simulated devices. Decide together with the Replace choices; Merge stays within one generation.
- **Recovery storage:** how bin expiry and Empty bin are coordinated across devices, when sync history can be trimmed safely, and how bin copies are stored. Purging a file must delete its contents from Drive, because the hidden folder is the only place that space can be freed. The user-facing rules are decided in [CONFLICT.md](CONFLICT.md).
- **Backup format:** the file format, version label and checks for portable backups, and how attached files are included. What a backup contains is decided in [CONFLICT.md section 8](CONFLICT.md#8-connection-replacement-and-account-safeguards).
- **Study city:** confirm SVG performance on Android with representative artwork and scene size, and define the record and reward mechanics for convergent automatic growth and concurrent offline edits. Gameplay questions are in [PRODUCT](PRODUCT.md#study-city).
