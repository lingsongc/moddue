# Bottom navigation — UI branch

26 November 2026. Branch `ui` is based directly on `main`. Android deployment, SQLite and sync work remain separate on `android-deployment-and-sync`; its uncommitted changes were preserved in the named stash `android-deployment-and-sync: preserved work before moving UI to ui`. No Android/sync commits were merged or cherry-picked.

## Selected design and implementation

- React Aria bottom bar under `src/layout/BottomNavigation/`, with Home, Calendar, Plus, Notes and More. The four destination buttons are disabled, outlined and have no active states. Only Plus opens `#/add-task`.
- Bar body: 64px plus bottom safe-area inset; top outer radii: 24px. Add task: 52px rounded square with 19.5px radius, rotated 45 degrees while the icon stays upright. Its left/right tips align with the bar's top edge.
- Cutout follows the rounded diamond with an 8px gap and 4px fillets at the two top joins. Preserve the transparent gap; the semicircle and narrower-gap experiments were rejected.
- Icons: Tabler `home`, `calendar`, `plus`, `notebook`, `apps`, 24px with 2px outline strokes. Destination labels are 11px. Plus has an accessible name and no visible label.
- Accent: `#5C6CFF` in light mode; `#4F46E5` in dark mode.
- App starts at Home. Plus opens Add task; Back and browser Back return Home. The title draft stays mounted during page switches. This branch has no SQLite dependencies or saving action: Add task currently contains only the title field, ready for further UI work.

## Validation

Before the branch split, desktop/390px/320px layout, light/dark accents, keyboard focus/activation, Back and draft preservation were checked in the browser. Storage tests belonged to the Android/sync checkout and do not establish acceptance on this branch. Revalidate build/typecheck and the draft-only page after the split. Android, screen readers and real keyboard/safe-area behaviour remain separate acceptance work.

Next: design and incrementally build the Add task page. Integrate persistence and sync later, once the separate foundation is ready. Local preview references remain under ignored `spikes/navigation/`.
