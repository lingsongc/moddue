# Moddue Design

The shared visual language and design principles for Moddue. These are defaults, not a component specification: a component may override them when its content, interaction or context requires it. Keep those exceptions in its implementation and show them on the Components page; do not catalogue them here.

User-visible workflows belong in [PRODUCT](PRODUCT.md), technical choices in [ADL](ADL.md), and recovery behaviour in [CONFLICT](CONFLICT.md). The Components page at `/components` demonstrates the actual reusable components. [Theme tokens](../src/shared/theme.css) and [typography tokens](../src/shared/fonts.css) define the implemented values.

## Principles

- Use a restrained, rounded visual language with clear hierarchy and generous separation between unrelated groups.
- Group through alignment and whitespace before adding containers. Avoid nested cards. A card identifies a distinct item; it is not the default wrapper for every section.
- Reuse the same visual roles across features. A new feature should feel like part of Moddue without requiring identical layouts.
- Web and app are separate views built from shared components. Narrow web remains web; wide app remains touch-first.
- Preserve meaningful alignment as content changes length. Let containers grow for accessibility instead of clipping useful content.
- Component-specific exceptions are allowed. Make them deliberate and local; do not let stylesheet load order decide which design wins.

## Shape and motion

### Rounded geometry

- Use the **3/8 rule** for fixed-height controls and square account pictures: corner radius = visible height × 3/8. A 40px control has 15px corners; a 48px control has 18px corners.
- Form fields use a 48px border-box height, including their 2px borders; multiline fields grow with their rows. Inset field buttons are 40px squares, 4px from the outer edge, with concentric corners. Search icons have equal space above, below and to the leading edge. Menu and selector rows have a 40px minimum height and grow when their content wraps. A menu that sets one value fills the current one with the tonal colour. Popover content starts 8px from the outer edge, including its 2px border.
- Text and icon tabs share a continuous background rail and a rounded selection thumb; selected tabs retain their semantic colour options. All segments use the same concentric corner shape. The thumb is 40px tall inside 4px of rail padding, 48px in all; the small variant has a 32px thumb and 16px icons in place of 20px, for tight spaces. The thumb's corner radius is 3/8 of its height, and the rail's adds the padding to it.
- A floating toolbar is 48px tall around 40px controls, with 15px control corners and concentric 19px outer corners. It has the navigation's surface colour and the same soft shadow as menus, which keeps its edge visible over a white PDF page or note. Controls that don't fit scroll sideways in one row, fading at an edge with more past it. Dividers separate groups of controls. The note toolbar follows the order of Google Docs: history, text style, a plus button for Insert (then the table menu while the cursor is in a table), character formatting, link, lists, then quote and code block. Where these don't fit in one row, it shows checklist, bullet list and bold, then Insert, then Undo and a More button that opens the rest in rows above; the bar keeps one width, so its buttons don't move. Its main row starts and ends at the bar's edges, with the spare width around the divider. While an equation is open, one bar with two rows replaces it: icon tabs for the tool groups above, with Inline and Block tabs and a LaTeX button kept at the end; the group's tools below, drawn as math on square buttons, with a box where something is to be typed unless a function's name says enough, and split by dividers into related sets. Its width is the same for every group, and each row scrolls on its own. A toolbar stays in the neutral surface colour, with the tonal fill only on tools that are on.
- A text button is its label alone, with an optional icon: no padding, background or border, so it lines up with the text around it. Hover gives the label a 2px underline. A notice's action is a text button, and the links in a folder's path look the same.
- Prefer rounded squares to circles for controls and account pictures. Small semantic marks and icon artwork may retain their own geometry.
- Keep nested corners **concentric**. An inner radius is the outer radius minus the distance between their curved edges, including padding and borders. Conversely, derive a surrounding surface's radius from the inner control and its inset.
- Content-sized surfaces take their corners from the controls and insets they contain; do not apply 3/8 to an arbitrarily tall card or dialog.
- Interaction feedback follows the intended hit area and its corner geometry. Keyboard focus rings align with the same surface as hover and press feedback, rather than outlining a differently sized inner element. Keep decorative feedback inside the interactive bounds; create visual overhang relative to separators by insetting the separators and using real internal padding.

### Outlines and elevation

- Use **2px** for visible component borders, dividers, icon strokes and keyboard focus rings. A note's title has no ring, as the text cursor shows its focus. Do not introduce 1px decorative strokes as a quieter alternative.
- A surface can be borderless when grouping, fill and elevation already make its bounds clear. Not every surface needs an outline; an intentional border uses the shared 2px weight.
- Floating surfaces (dialogs, bottom sheets, menus, popovers, tooltips and toasts) have no visible outline: the raised surface colour and shadow separate them. Each keeps a transparent 2px border, which forced-colours mode draws.
- Supporting outlines use the border role; editable controls use the stronger control-outline role; keyboard focus uses the focus role.
- Raised surfaces use the raised surface colour and a restrained shadow to separate them from the page. Reserve backdrops for modal interactions.
- Small offsets, optical corrections, corner radii and invisible accessibility dimensions are not stroke weights and need not be multiples of 2px.

### Motion

- Motion explains state and spatial relationships. Keep it brief and restrained rather than decorative.
- Transient surfaces fade and grow from the trigger or their point of origin; exits reverse the entrance. Layout changes should preserve spatial continuity.
- Use roughly 120–180ms for local feedback and about 200ms for structural transitions. The default entrance curve is `cubic-bezier(.16, 1, .3, 1)`; exits may accelerate away.
- Press feedback is a small contraction, returning to the resting size on release even when a popup remains open.
- Hover, press, selection and keyboard focus are distinct states. Selection must remain clear without a pointer hovering over it.
- Respect reduced motion: remove animations while applying the resulting state immediately.

## Spacing and grouping

Use a 4px rhythm for ordinary spacing, with 2px for fine separation. Choose spacing by relationship, not by component name.

| Default | Purpose |
|---|---|
| 2px | Fine separation in dense content |
| 4px | Tightly related items or compact stacked information |
| 8px | Related controls, icon/text separation and compact container insets |
| 12px | Comfortable separation within a group |
| 16px | Ordinary content padding, form-item spacing and tile gaps |
| 24–28px | Separate content groups or sections |
| 32–40px | Major page groups and spacious desktop gutters |

- Space within a group is smaller than the space separating it from the next group.
- **8px is a compact inset, not universal card padding.** Use 16px for ordinary content surfaces and allow larger insets for reading or modal content. A dense action card can use 8px when its controls and corners fit comfortably.
- Keep padding optically balanced. A floating label, colour marker, trailing menu or icon may require a deliberate asymmetric inset.
- Spacing values may vary to satisfy concentric geometry, text line height, touch targets or a component's purpose. Do not force every distance onto the spacing scale.
- Do not insert dividers merely to fill space. If used, they distinguish adjacent items or groups and follow the shared 2px weight.

## Layouts

The web and app builds each have a narrow and a wide layout. A narrow web window stays in the web view; a wide app window stays in the app view. Tablets, foldables and rotated phones follow the available window width, and the arrangement adapts when that width changes.

| | Wide web | Narrow web | Narrow app | Wide app |
|---|---|---|---|---|
| **When** | Web view, 840px and wider | Web view, below 840px, including phone browsers | App view, below 840px | App view, 840px and wider |
| **Primary input** | Mouse and keyboard | Mouse and keyboard, usable by touch | Touch | Touch, with wider arrangements |
| **Navigation** | Sidebar, expanded or compressed by the user | Compressed sidebar; a menu opens the full sidebar over the page | Bottom navigation | Navigation rail |
| **Short forms** | Dialog | Dialog | Page or bottom sheet; navigation stays available | Second pane where available, otherwise page or bottom sheet; navigation stays available |
| **Confirmations** | Dialog | Dialog | Dialog | Dialog |
| **Page padding** | 40px | 16–24px side gutters, 24px above and below | 16–24px side gutters; clear bottom navigation and safe areas | 24px side gutters; clear the rail and safe areas |
| **Sync status** | Sidebar account control | Sidebar account control | Home page header | Bottom of navigation rail |
| **Multi-step flow progress** | Vertical, with labels | Horizontal markers | Horizontal markers | Vertical, with labels |
| **Second pane** | Available where appropriate | None | None | Available where appropriate |

- One shared **840px** window boundary distinguishes narrow and wide arrangements. Inside a page, components respond to their available container width instead of introducing independent window breakpoints. The boundary remains subject to device review under Open questions.
- The narrow web navigation menu is modal and overlays the page rather than pushing it. Closing it returns focus to its trigger.
- Standalone page titles span the full available width inside the page padding in both views. Form bodies stay centred, and Save, Cancel and equivalent form actions align with the form rather than the full-width title.
- Forms use a readable content column; collections, schedules and dashboards use available space. Long reading content limits its own line length: a note's title, toolbar and text share one centred reading column. The note's toolbar floats at the bottom, centred on that column and only as wide as its tools, above the app's navigation or the on-screen keyboard. In the app's narrow layout the bottom navigation hides while the note's text or an equation in it is being edited.
- The PDF viewer covers the whole window. Its top bar has the sidebar's surface colour and 23px corners along its bottom edge, with no line under it. It has Close, the file's name, the page number and a menu for the file; a wide window adds Find and the zoom to it. In a narrow window Find is in the menu, and zooming is by pinch, or by Ctrl and the mouse wheel. Find pops up as a small bar over the top right of the pages, without moving them: the search field with the match count at its end, such as 1 / 272, then Previous, Next and Close.
- A PDF opens at its true size, or fitted to the width when the window is narrower than that. Pressing the zoom level fits it to the width.
- Keys work on the PDF's pages without a control: arrows, Page Up and Page Down, Space, Home and End move, and + and − zoom. Ctrl+F finds. Ctrl+Z and Ctrl+Y undo and redo annotations, and Delete removes the selected one. Escape and Android's Back close an open menu or comment first, then end typing in a text box, put down the chosen tool, clear the selection, close Find, and last close the PDF.
- The PDF's annotation toolbar floats at the bottom centre of the pages: undo and redo, then Text highlight, Underline and Strikethrough, then Pen, Freehand highlighter and Eraser, then Comment and Text box, then Shapes, one button whose menu has Rectangle, Ellipse, Line and Arrow and which shows the chosen one, then Picture, then the chosen tool's colour, line width and text size. In the Android app Picture opens a menu with Choose picture and Paste picture. On a touch screen, Pen, Freehand highlighter and Eraser also offer Draw with finger. Where these don't fit in one row, it shows Text highlight, Pen, Eraser and Comment, then colour, Undo and a More button that opens the rest in rows above, as the note toolbar does. With the rest closed, a chosen tool from there takes the place of the one it is grouped with, so it stays in view. While an annotation is selected, it shows that annotation's Edit text, Add note or Open note, colour, line width, text size and Delete in place of the tools. For several, it shows only the choices they all share, and one they differ in has an empty swatch, a medium line or a dash for the text size, and is called mixed. Nothing snaps into line while it is moved. A selection has a 2px outline and round handles in the primary colour, each with a white edge; the marks themselves look as they do in the PDF. A selected stroke has no resize handles, a picture has them only at its corners, and several marks that include either have none. A picture not on the device yet is a grey dashed box with a picture icon. Selected text has its own small toolbar beside it, with the three marks and Copy. A mark with a note has a small round badge, red (`#c62828`) with a white edge, at its top right corner. A comment is the message-square-lines icon, filled with its colour, with no outline and its lines cut out so the page shows through, and a ring of the same shape when selected. With the Comment tool chosen, the same icon, slightly see-through, follows a mouse or a hovering pen, where a press will put it. It, and the note on a mark, opens in a popover beside it in the web view and a bottom sheet in the app view.
- PDF pages stay white in both themes, so annotation colours are fixed values. Highlights, the highlighter and comments use light fills that keep black text readable: Yellow `#ffd54a`, Green `#a5e887`, Blue `#9ad0ff`, Pink `#ffb0d0` and Orange `#ffc080`. Underline, Strikethrough, Pen, shapes and Text box use dark colours with at least 4.5:1 contrast on white: Red `#c62828`, Blue `#1d4ed8`, Green `#15803d`, Purple `#7e22ce` and Black `#18181a`. Every colour is named in its menu. Text sizes are 10, 12, 14, 18, 24 and 32, starting at 14. Lines are Thin, Medium or Thick, starting at Medium: 1, 2 and 4 points for the pen and shapes, and 8, 14 and 22 for the highlighter, which lets the text show through.
- Dialog and sheet headings belong inside their own surface. Full-screen onboarding may have a separate composition.
- Keep visible control sizes consistent across layouts. Enlarge touch hit areas rather than enlarging every control on a tablet.
- Safe-area insets and persistent navigation must not cover content. Full-screen setup follows the same layout gutters; onboarding can use its own composition.
- Prefer natural growth and wrapping; use horizontal scrolling for genuinely continuous content such as a schedule or a compact option rail.
- The bar for selected items covers the search and filters without changing their space, so rows never move under the pointer between two clicks.
- Search results are always a list. Each has its name, then a note's excerpt of up to two lines, with its place and the item's usual details in secondary text at the right end. The icon and these details are vertically centred in the row. In a narrow list the details are under the name instead. The words found, in names and excerpts, are semibold in the primary foreground colour, without a fill, so they don't look selected. The Grid/List switch stays in place during a search, showing the view chosen for browsing.
- Notes browsing toolbars place search first, an icon-only add menu next and the Grid/List switch at the right edge. Kind filter chips sit on a second row below search, in both display modes and every Notes folder. In a narrow view, search takes a whole row, with the add menu and Grid/List switch right-aligned above it.
- A Notes folder's title and search sit exactly where the overview's do. The path to the folders above is drawn in the space over the title, and a module's full name follows its code on the same line in supporting text, cut short if it doesn't fit.
- Lists of choices that are ticked show an empty checkbox on each one that isn't. Lists that take one choice show none.
- Grid folder, note and file tiles share the row width between a minimum and a maximum size, with at least two to a row on a phone.
- Internal scroll areas can fade at edges with more content. No fade is needed when content fits, and the whole page does not fade. Web scrollbars remain usable; app layouts can hide them while retaining scrolling and clear content cues.

## Accessibility and input

- Touch targets are at least **48×48px**, with nonoverlapping hit areas. Web enlarges targets for a coarse primary pointer; app is touch-first even with a trackpad. Mouse targets follow the visible controls.
- Keyboard use is what the standard components and the browser give, with focus shown by a 2px ring and returned after temporary surfaces close. No feature needs its own way to be used by keyboard, and annotating PDFs doesn't have one.
- Use native or accessible component semantics, meaningful labels and useful error announcements. Give icon-only actions accessible names and hide decorative artwork from assistive technology.
- Colour is never the only way to communicate status, selection or identity. Keep readable labels or another accessible cue.
- Selected rows are filled, cut and dragged rows fade, and a place that accepts a drop is outlined. Anything that can be dragged also has a command that does the same.
- Respect browser text sizing and zoom. Use rem-based typography; do not fix the root font size to 16px. Let layouts adapt before hiding information.
- Truncation is for space-constrained summaries. Keep the full text available to assistive technology and through the relevant detail view.
- Failed actions retain the user's input and explain how to recover. Pending controls communicate progress and prevent accidental repeated submission.

## Colour

The app follows the system light/dark appearance by default and allows the user to override it ([PRODUCT](PRODUCT.md#general-usability)). Tokens are defined in [src/shared/theme.css](../src/shared/theme.css). Components use role tokens, never hex values.

| Role / token | Light | Dark |
|---|---|---|
| Page background (`--background`) | `#F7F7F8` | `#18181A` |
| Content surface (`--surface`) | `#FFFFFF` | `#222225` |
| Raised surface (`--surface-raised`) | `#FFFFFF` | `#2B2B2F` |
| Strong neutral surface (`--surface-strong`) | `#E4E4E9` | `#34343A` |
| Neutral status fill (`--neutral-container`) | `#D8D8DD` | `#46464C` |
| Alternating schedule bands (`--schedule-band`) | `#EFEFF2` | `#222225` |
| Main text (`--text-primary`) | `#18181A` | `#F7F7F8` |
| Supporting text/icons (`--text-secondary`) | `#52525A` | `#A3A3A9` |
| Placeholder (`--text-placeholder`) | `#6B6B73` | `#A3A3A9` |
| Disabled text (`--text-disabled`) | `#94949C` | `#76767D` |
| Primary fill (`--primary`) | `#4F46E5` | `#5664F5` |
| Primary text/icons on neutral surfaces (`--primary-foreground`) | `#4338CA` | `#9CA7FF` |
| Text/icons on primary fill (`--on-primary`) | `#FFFFFF` | `#FFFFFF` |
| Tonal primary background (`--primary-container`) | 18% primary in surface | 24% primary in surface |
| Subtle primary emphasis (`--primary-subtle`) | 10% primary, see-through | 18% primary, see-through |
| Secondary (`--secondary`) | `#0F766E` | `#6CCFC4` |
| Tonal secondary background (`--secondary-container`) | `#D1FAE5` | `#153D3A` |
| Success (`--success`) | `#0B5850` | `#86DED4` |
| Success background (`--success-container`) | `#A7EBD0` | `#1C524D` |
| Warning (`--warning`) | `#8A3506` | `#FED470` |
| Warning background (`--warning-container`) | `#FBDC8C` | `#5C3F18` |
| Attention (`--attention`) | `#C98500` | `#FED470` |
| Error (`--error`) | `#96190F` | `#FFBAB4` |
| Text/icons on error fill (`--on-error`) | `#FFFFFF` | `#18181A` |
| Error background (`--error-container`) | `#FCCAC5` | `#74231A` |
| Information (`--info`) | `#1249AB` | `#A3D7FF` |
| Information background (`--info-container`) | `#C3DAFB` | `#1B4468` |
| Borders/dividers (`--border`) | `#E4E4E7` | `#3A3A3E` |
| Control outlines (`--border-control`) | `#85858E` | `#76767D` |
| Keyboard focus (`--focus-ring`) | Alias of primary foreground | Alias of primary foreground |
| Modal backdrop (`--scrim`) | `#18181A` at 10% | Black at 45% |
| Surface shadow (`--shadow-color`) | `#18181A` at 16% | Black at 40% |

- **Naming:** indigo is primary and teal is secondary. `--text-secondary` is neutral supporting text and is unrelated to `--secondary`.
- **Contrast:** text on coloured fills reaches at least 4.5:1, and the fill at least 1.2:1 (light) or 1.4:1 (dark) against the page so its shape stays visible. Control outlines reach 3:1.
- **Hover and selected:** hover uses `--primary-subtle`, which is see-through so it works on every surface. Selected and tonal items use `--primary-container`.
- **Disabled text:** `--text-disabled` is below the 4.5:1 text contrast minimum, so it is only for disabled controls and decorative content. Never use it for text the user needs to read.
- **Status semantics:** Pending is amber (`--warning`/`--warning-container`), Ongoing is blue (`--info`/`--info-container`) and Done is green (`--success`/`--success-container`). Red stays reserved for overdue tasks and failures. Status always also has a label or icon.
- **Module colours:** ten fills, `--module-sky`, `-teal`, `-green`, `-olive`, `-ochre`, `-rust`, `-rose`, `-berry`, `-violet` and `-slate`, with `--on-module` for text and icons on them. Light mode uses medium fills with white text; dark mode uses muted pastels with `#18181A` text, never saturated neon. Every pair passes 4.5:1. The app's primary indigo is not among them. Pair module colours with readable identity; compact summaries must still expose that identity accessibly.

| Module colour | Light | Dark |
|---|---|---|
| Sky | `#1F6FAE` | `#9CC5E8` |
| Teal | `#0F766E` | `#8CCFC8` |
| Green | `#3A7A2E` | `#A9D29C` |
| Olive | `#66701A` | `#CBD38F` |
| Ochre | `#985A0A` | `#E6C285` |
| Rust | `#B3461F` | `#EFAF92` |
| Rose | `#BE3455` | `#EFA8B6` |
| Berry | `#A33A7E` | `#E2A9CF` |
| Violet | `#7444B0` | `#C3AFE6` |
| Slate | `#516072` | `#B4BFCC` |
| Text on module colours (`--on-module`) | `#FFFFFF` | `#18181A` |

## Typography

Use Urbanist 700 for headings and the app name, and Google Sans for body text and controls. Fonts load locally. Use semantic type roles rather than arbitrary per-page sizes; pixel equivalents below assume the browser's 16px default.

| Role / token | Font | Size / line height | Weight |
|---|---|---|---|
| Full-screen flow title (`--type-display`) | Urbanist | 40 / 44px | 700 |
| Page title (`--type-page`) | Urbanist | 28 / 36px | 700 |
| Section title (`--type-title`) | Urbanist | 20 / 28px | 700 |
| Small heading (`--type-heading`) | Urbanist | 16 / 24px | 700 |
| Body (`--type-body`) | Google Sans | 16 / 24px | 400 |
| Compact body (`--type-compact`) | Google Sans | 14 / 20px | 400 |
| Button label (`--type-button`) | Google Sans | 14 / 20px | 600 |
| Field label (`--type-label`) | Google Sans | 12 / 16px | 400, grade 100 |
| Supporting/error text (`--type-support`) | Google Sans | 12 / 18px | 400 |
| Badge label (`--type-badge`) | Google Sans | 12 / 16px | 600 |
| Navigation labels (`--type-navigation`) | Google Sans | 12 / 16px | 500 |

- Use a clear hierarchy of page title, section title, small heading, body and supporting text. Supporting information is quieter through role and colour, not through inadequate contrast.
- Aligned numeric displays use tabular numbers. Emphasis should not make a control unexpectedly change width.
- Primary list text uses medium weight (500); supporting list text uses regular weight (400). Keep the text size and line height appropriate to their semantic roles, using weight and colour to establish a consistent hierarchy across lists.
- Labels and names use title case, with short articles, conjunctions and prepositions lowercase unless first. Page titles, flow steps, buttons, navigation, tabs and sentence-like help or error text use sentence case.
- Author text in the intended case; do not apply CSS capitalisation that makes the visible text differ from its accessible name.

## Icons

Use Keyline icons and their filled variants, with the default 2px stroke; 16px icons in small tabs use 2.25px so their lines don't look light. Set icon sizes explicitly. Use 20px for ordinary controls, 16px for compact supporting information and 24px for prominent touch navigation as general defaults.

Use a consistent symbol for the same concept across features. Filled variants can identify selected destinations. Icons support labels and hierarchy; avoid decorative icons that make content harder to scan.

## Illustration

Use one cohesive illustration style that sits comfortably alongside the interface. Keep perspective, proportions, lighting and detail consistent. Artwork should support the academic tools, with restrained colour, lightweight assets and purposeful motion. Feature-specific art direction and rendering choices are defined with that feature.

## Open questions

- The second pane for tasks, and for a list beside an open note, in the wide layouts: what shows before an item is chosen, what opens beside the list, and what Back does.
- The 840px boundary between the narrow and wide layouts, to be reviewed on devices.

- Layouts for the bin, backup/restore and account screens. Their behaviour is in [CONFLICT.md](CONFLICT.md).
