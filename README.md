# Moddue

React + TypeScript application using Vite and React Aria Components. The page contains a task-title field and Save button. Reusable components remain in `src/components`.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Save trims and validates the title, then commits a task and pending operation together in IndexedDB. Success appears only after the transaction commits; failures retain the input. The saved-task count is restored after reload. There is no task list or cloud sync yet.

This uses the isolated `moddue-task-prototype` database for persistence feasibility. Its minimal records are separate from the production schemas; this does not finalise the production database or sync protocol. Clearing browser/app storage removes these prototype records. Browser offline cold startup remains unimplemented; the Android APK bundles its assets for offline launch.

## Components

`src/components/Button/Button.tsx` exports the shared `Button` and its types. Use `variant="primary"`, `"secondary"`, `"text"`, `"icon"`, or `"outline"`. Icon buttons require `aria-label` or `aria-labelledby`.

Buttons default to the primary colour and accept `color`, `onColor`, `height`, `width`, `padding` (horizontal), `fontSize`, and `iconSize`. Numeric dimensions are pixels; strings accept CSS lengths. Icon buttons are rounded squares, use `height` for both sides, and follow the same height × 3/8 corner radius as every other variant. `iconPosition` accepts `left` or `right`. Use React Aria's `onPress` and `isDisabled` props for interaction.

Natural width reserves equal icon slots for true label centring. Under constraint, the empty slot shrinks first; longer labels stay on one line and truncate with an ellipsis, preserving the full accessible name. Defaults are 40px height, 14px font, rounded corners with radius equal to 3/8 of height (15px at the default height), 16px icons and 8px icon gap. The minimum useful width must accommodate horizontal padding, borders, an icon and its gap.

Component CSS is colocated with each component and uses CSS Modules and CSS custom properties. This is the current component convention; it does not select storage, sync, editor or Android tooling.

Fonts are bundled through `@fontsource-variable/google-sans` (full variable face, including grade) and `@fontsource-variable/urbanist`, with their copyright and SIL Open Font Licenses. Sources: [Google Sans](https://github.com/google/fonts/tree/main/ofl/googlesans), [Urbanist](https://github.com/google/fonts/tree/main/ofl/urbanist). No runtime font CDN is required.

## Validation

```sh
npm run typecheck
npm run build
```

While Vite is running, open `/tests/taskRepository.browser.html` and click **Run storage tests**. The dependency-free browser checks exercise real IndexedDB: committed task/outbox data after reopening, blank-title rejection, rollback when the outbox write fails, and concurrent saves. Each check uses a unique disposable test database. No CLI test runner has been selected.

Check the page separately: empty/whitespace submission shows validation; click or Enter saves once; successful save clears the submitted title; reload restores the saved count. Browser resizing does not replace Android or screen-reader acceptance testing.

## Android app — Android Studio workflow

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

## Android Chrome testing — optional browser workflow

Start an existing phone in Android Studio's Device Manager (local SDK inspection found `Medium_Phone` and `Medium_Phone_2`). For browser-level testing, run Vite on a fixed port:

```powershell
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

In another terminal, with one emulator running:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -e reverse tcp:5174 tcp:5174
```

Open `http://localhost:5174` in emulator Chrome. Port forwarding keeps the development origin on localhost. See the official [local-server access guide](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) and [virtual-device guide](https://developer.android.com/studio/run/managing-avds).

Test keyboard appearance, Enter submission, rotation, large text, saving while connectivity changes, browser force-stop/reopen and emulator restart. Keep the same origin/port and do not clear storage when testing retention. This workflow validates Chrome on Android; use the installed Capacitor app for APK/WebView lifecycle checks. Repeat core journeys on a physical Android device before release.

App touch areas must be at least 48×48, including 40px visible buttons. Reserve non-overlapping layout space for expanded hit regions when integrating app screens. Mobile visual defaults may be larger but are not confirmed; Android touch validation remains outstanding.

Form-field components live in `src/components/Fields` with shared CSS Module styles. Date/time values use React Aria types and `@internationalized/date`; the eventual task workflow resolves omitted deadline times to 23:59. The current title-only form has no deadline input. See `docs/DESIGN.md` for field defaults and validation scope.

Fields default to 52px height and 16px content text, with rounded corners equal to 3/8 of height (19.5px). Labels use Title Case, 12px Google Sans and grade 100, aligned with content. Fields are required by default. Pass `isRequired={false}` for the automatic “(Optional)” label, `description` for supporting text, and `isInvalid`/`errorMessage` for errors. Supporting areas collapse completely when there is no displayed help or error.

Borders and focus indicators are 2px. Field icons are Tabler 20×20px with 2px strokes; button icons default to 16×16px with 2px strokes. Date/time icon buttons remain square as field height grows (48×48 at 52px; 60×60 at 64px). App touch targets are at least 48×48.

All popovers use 8px padding, matching field radius and content font size. Inner radius is outer radius minus padding. Selector cards match field width; date/time popups use content width within viewport bounds. Selected options are primary-filled and hover is tonal. Selector arrows rotate while open. The calendar aligns right and uses a 2px today marker and an animated keyboard focus frame. Time wheels loop in both directions, animate with an ease-out curve, step one digit per wheel event, and support touch snapping and keyboard input. Motion honours reduced-motion preferences.
