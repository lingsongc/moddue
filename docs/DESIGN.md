# Moddue Design

Visual and interaction specifications. Product behaviour is in [PRODUCT.md](PRODUCT.md); technical decisions are in the [ADL](ADL.md). All values below are current defaults and may be tuned during implementation.

Shared components live in `src/shared/components`. The view entry points are `src/web/App.tsx` and `src/app/App.tsx`.

## Principles

- **No nested cards.** Group content with spacing, headings and dividers. Home follows the [Home widget grouping](#home-widget-grouping) rules. Kanban columns are unboxed groups with no card background, border or shadow; only task cards and Handbook cards are cards.
- **Separate web and app views.** The web view and the app view have their own pages and navigation, built from the same components ([ADL-013](ADL.md#adl-013)). A stretched app page is not the web design, and a narrow web window is not the app view.
- **Shared components are product-neutral.** Feature-specific designs belong to their feature.

## Accessibility and input

- **Touch targets:** at least 48×48px (CSS pixels on web, dp on native), including around 40px visible controls. Reserve nonoverlapping space for them. The web view enlarges hit areas only when the primary pointer is coarse (`(pointer: coarse)`), never by viewport width. The app view is touch-first and always enlarges them, including on tablets used with a trackpad.
- **Mouse targets:** in the web view they match the visible control exactly. Never enlarge them.
- **Focus and borders:** keyboard focus is always visible. Focus indicators and component borders are 2px.
- **Semantics:** controls have accessible labels and useful error announcements, and colour contrast is adequate. Decorative icons are hidden from assistive technology, and icon-only controls have an accessible name.
- **Motion:** every animation is disabled under `prefers-reduced-motion: reduce`. State changes still apply immediately.
- **Inputs by view:** the web view supports full keyboard use and comfortable note writing, and stays usable by touch in phone browsers. The app view supports touch, on-screen keyboards, quick task capture and readable timetable/deadline views.
- **Text scaling:** respect the browser's font-size preference; never fix the root at 16px.

## Layouts

Every screen follows one of four layouts. The view is fixed by the build ([ADL-013](ADL.md#adl-013)); within a view, the window width picks the layout, with one boundary at **840px** for both views. Tablets, open foldables and rotated phones follow the same rule, and the layout changes when a foldable opens or the screen rotates.

| | Web | Narrow web | App | Wide app |
|---|---|---|---|---|
| **When** | Web view, 840px and wider | Web view, below 840px, phone browsers included | App view, below 840px | App view, 840px and wider |
| **Built for** | Mouse and keyboard | Mouse and keyboard, usable by touch | Touch | Touch, with the web layout's arrangements |
| **Navigation** | [Sidebar](#sidebar-web-view), expanded or compressed by the user | [Sidebar](#sidebar-web-view), always compressed, with a menu button that opens the full sidebar over the page | [Bottom bar](#bottom-navigation-app-view) | [Navigation rail](#navigation-rail-app-view) |
| **Adding a task or event, and other short forms** | Dialog | Dialog | Page or bottom sheet; the bottom bar stays | The second pane where the screen has one, otherwise a page or bottom sheet; the rail stays |
| **Confirmations** | Dialog | Dialog | Dialog | Dialog |
| **Page padding**, full-screen setup included | 40px | [Page gutter](#page-gutter) at the sides, 24px above and below | [Page gutter](#page-gutter) at the sides; the bottom clears the bottom bar | 24px at the sides |
| **Sync status** | Sidebar account button | Sidebar account button | Home's page header | Bottom of navigation rail |
| **Setup stepper** | Vertical, with labels | Horizontal markers | Horizontal markers | Vertical, with labels |
| **Second pane** | Available | None | None | Available |

- **Layout decides arrangement; space decides columns.** The table is the only place window width chooses anything. Within a screen, a component that splits into columns, such as paired form fields or timetable module details beside their class fields, does so by the width it actually has, so the same component works beside a 240px sidebar, a 72px sidebar or a rail. No screen defines its own window breakpoints.
- **Content width:** form pages such as adding a task or event, Handbook setup, Edit Handbook and a module's page keep their bodies in a centred column of up to about 688px. The Manual timetable editor, whose module details sit beside their class fields, uses a wider column of up to about 1080px. Every other page, including Tasks, Notes folders, the timetable and Home, uses the full width beside the navigation. In both web and app views, standalone page titles span the full available page width within its padding, independently of the content column; this includes custom heading bands and full-screen setup titles. Page-level header actions follow the header, while Save, Cancel and equivalent form actions align with their centred form. Dialog and sheet titles stay inside their containers, and welcome onboarding keeps its own composition. Long reading text, such as a note body, limits its own line length inside its component rather than capping the page.
- **Control sizes are the same in every layout.** Type, buttons and fields keep one scale in all four layouts, in line with Material 3 on Android: 16px body text, 40px buttons with 14px labels (52px on the [welcome page](#welcome-page)), and 52px fields. Touch layouts enlarge hit areas to 48px ([Touch targets](#accessibility-and-input)), not the visible controls, and wide app does not step up for tablets.
- **Home** lays out its one ordered, sized widget list ([PRODUCT](PRODUCT.md#home)) in as many columns as fit: one on a phone, two from about 600px, more in wider windows. Column counts are tuned on devices.
- **Second pane:** in the wide layouts, Notes and tasks can show the list beside the open item. What fills it is settled with those pages ([Open questions](#open-questions)).
- **Scrolling:** the web view uses thin scrollbars, `--border-control` on a transparent track. Both app layouts hide every scrollbar, so one never shifts the content or navigation. In both views, areas that scroll inside a page (tabs, filter chips, the timetable, dialogs, sheets, menus, selector lists, date pickers and the calendar's day view) fade over 24px at each edge that has more content, as a transparent mask whose opacity follows a smooth ease-in-out curve rather than a straight line. Nothing fades when the content fits, and the page itself never fades. `ScrollFade` in `src/shared/components` owns the fade.

| Item | Value |
|---|---|
| <a id="page-gutter"></a>Page gutter | `--page-gutter`: 16px on phones, growing with the window to 24px from 600px wide |
| List row minimum | `--list-row-min-height`: 56px including content padding; rows grow for wrapped text |
| Sidebar width | 240px expanded, 56px compressed |
| Navigation rail width | About 80px plus the left safe-area inset |
| Paired form fields | Two columns 12px apart, stacking only when the pair no longer fits: below 300px for selectors, times and short text, 310px for a date with a time, and 354px for two dates. `FieldPair` in `src/shared/components/Fields` owns these limits |

## Home widget grouping

- Widgets are borderless sections with no surrounding background or shadow. Group each section through a consistent title row, aligned content and whitespace, with more space between widgets than between items inside one widget.
- The title row holds the widget title, its open-feature action and its menu. Content shares the header's left and right alignment. Task cards keep their own backgrounds inside the section.
- Show a temporary widget outline and a highlighted drop area while rearranging or resizing.
- A thin divider beneath widget headers remains an option; its use, exact spacing and header controls are open in [Open questions](#open-questions).

## Study city

- Use a steeper, more top-down view than [Modulo's city](https://github.com/yujiankoh/modulo), with a cohesive illustrated style and consistent building perspective, proportions, lighting and detail.
- Use one art direction that sits comfortably alongside Moddue; there is no selectable city colour scheme. Menus, typography and controls use the app's design language. Keep the presentation restrained so it supports the academic tools.
- Keep artwork and animation lightweight. Exact artwork, scene scale and animation scope remain open; the rendering approach is in [ADL-016](ADL.md#adl-016).

## Colour

The app follows the system light/dark appearance by default, and `html[data-theme]` forces the user's choice ([PRODUCT](PRODUCT.md#general-usability)). The choice is the Theme row on the [Account page](#account-page). Tokens are defined in [src/shared/theme.css](../src/shared/theme.css). Components use role tokens, never hex values.

| Role / token | Light | Dark |
|---|---|---|
| Page background (`--background`) | `#F7F7F8` | `#18181A` |
| Cards and fields (`--surface`) | `#FFFFFF` | `#222225` |
| Dialogs, sheets, popovers, menus and toasts (`--surface-raised`) | `#FFFFFF` | `#2B2B2F` |
| Inactive chips (`--surface-strong`) | `#E4E4E9` | `#34343A` |
| Neutral badges (`--neutral-container`) | `#D8D8DD` | `#46464C` |
| Calendar weekends and timetable alternating rows (`--schedule-band`) | `#EFEFF2` | `#222225` |
| Main text (`--text-primary`) | `#18181A` | `#F7F7F8` |
| Supporting text/icons (`--text-secondary`) | `#52525A` | `#A3A3A9` |
| Placeholder (`--text-placeholder`) | `#6B6B73` | `#A3A3A9` |
| Disabled text (`--text-disabled`) | `#94949C` | `#76767D` |
| Primary fill (`--primary`) | `#4F46E5` | `#5664F5` |
| Primary text/icons on neutral surfaces (`--primary-foreground`) | `#4338CA` | `#9CA7FF` |
| Text/icons on primary fill (`--on-primary`) | `#FFFFFF` | `#FFFFFF` |
| Tonal primary background (`--primary-container`) | 18% primary in surface | 24% primary in surface |
| Hover fills and today in the timetable (`--primary-subtle`) | 10% primary, see-through | 18% primary, see-through |
| Secondary (`--secondary`) | `#0F766E` | `#6CCFC4` |
| Tonal secondary background (`--secondary-container`) | `#D1FAE5` | `#153D3A` |
| Success (`--success`) | `#0B5850` | `#86DED4` |
| Success background (`--success-container`) | `#A7EBD0` | `#1C524D` |
| Warning (`--warning`) | `#8A3506` | `#FED470` |
| Warning background (`--warning-container`) | `#FBDC8C` | `#5C3F18` |
| Attention dot (`--attention`) | `#C98500` | `#FED470` |
| Error (`--error`) | `#96190F` | `#FFBAB4` |
| Text/icons on error fill (`--on-error`) | `#FFFFFF` | `#18181A` |
| Error background (`--error-container`) | `#FCCAC5` | `#74231A` |
| Information (`--info`) | `#1249AB` | `#A3D7FF` |
| Information background (`--info-container`) | `#C3DAFB` | `#1B4468` |
| Borders/dividers (`--border`) | `#E4E4E7` | `#3A3A3E` |
| Control outlines (`--border-control`) | `#85858E` | `#76767D` |
| Keyboard focus (`--focus-ring`) | Alias of primary foreground | Alias of primary foreground |
| Modal backdrop (`--scrim`) | `#18181A` at 10% | Black at 45% |
| Popover and menu shadow (`--shadow-color`) | `#18181A` at 16% | Black at 16% |

- **Naming:** indigo is primary and teal is secondary. `--text-secondary` is neutral supporting text and is unrelated to `--secondary`.
- **Contrast:** badge and button labels reach at least 4.5:1 on their fill, and the fill at least 1.2:1 (light) or 1.4:1 (dark) against the page so its shape stays visible. Control outlines reach 3:1.
- **Hover and selected:** hover uses `--primary-subtle`, which is see-through so it works on every surface. Selected and tonal items use `--primary-container`.
- **Disabled text:** `--text-disabled` is below the 4.5:1 text contrast minimum, so it is only for disabled controls and decorative content, such as days outside the month. Never use it for text the user needs to read.
- **Task status colours:** Pending is amber (`--warning`/`--warning-container`), Ongoing is blue (`--info`/`--info-container`) and Done is green (`--success`/`--success-container`). Red stays reserved for overdue tasks and failures. Status always also has a label or icon. These colours are theme tokens, not stored task data. The generic progress bar stays primary.
- **Module colours:** ten fills, `--module-sky`, `-teal`, `-green`, `-olive`, `-ochre`, `-rust`, `-rose`, `-berry`, `-violet` and `-slate`, with `--on-module` for text and icons on them. Light mode uses medium fills with white text; dark mode uses muted pastels with `#18181A` text, never saturated neon. Every pair passes 4.5:1. The app's primary indigo is not among them. Module codes or titles remain visible so colour is not the only identifier, except on calendar chips, where the module is in the accessible name, tooltip and details.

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

Sans-serif only. **Urbanist 700** is used for headings and the app name beside the logo; **Google Sans** for body text and controls. Tokens are in [src/shared/fonts.css](../src/shared/fonts.css) and use rem sizes; the pixel values below assume a 16px browser default.

| Role / token | Font | Size / line height | Weight |
|---|---|---|---|
| Full-screen flow title (`--type-display`) | Urbanist | 40 / 44px | 700 |
| Page title (`--type-page`) | Urbanist | 28 / 36px | 700 |
| Section/dialog title (`--type-title`) | Urbanist | 20 / 28px | 700 |
| Small heading (`--type-heading`) | Urbanist | 16 / 24px | 700 |
| Body, fields and tabs (`--type-body`) | Google Sans | 16 / 24px | 400 |
| Compact body (`--type-compact`) | Google Sans | 14 / 20px | 400 |
| Button label (`--type-button`) | Google Sans | 14 / 20px | 600 |
| Field label (`--type-label`) | Google Sans | 12 / 16px | 400, grade 100 |
| Supporting/error text (`--type-support`) | Google Sans | 12 / 18px | 400 |
| Badge label (`--type-badge`) | Google Sans | 12 / 16px | 600 |
| Navigation labels (`--type-navigation`) | Google Sans | 12 / 16px | 500 |

- **Selected tabs:** emphasised with Google Sans grade 100 at a constant weight of 400, so their width doesn't change.
- **Numbers:** aligned numeric displays use tabular numbers.
- **Form headings:** small form-group headings use the small-heading role. Picker headings use the field's content size.
- **Casing:** labels and names use title case: field labels, form section and group headings (Handbook Period), and the names of things chosen or listed, such as menu options, special weeks and period names (Secondary School, Self Revision, July Semester). Capitalise major words; keep articles, short conjunctions and prepositions such as "a", "an", "the", "and", "or", "of", "in", "on", "at", "to" and "for" lowercase unless they begin the label (Year of Study). Page and flow titles, setup step names, buttons, navigation, tabs and anything written as a sentence (help text, errors, notices, captions) use sentence case. Author text in its case so the visible text and accessible name agree; never apply CSS capitalisation.

## Shape and motion

- **Rounded corners:** height × 3/8 for buttons, icon buttons, tabs, fields and account pictures, which are rounded squares, never circles (15px at 40px, 19.5px at 52px, 36px at 96px). Nested surfaces subtract the gap or border so their corners stay concentric.
- **Popovers:** enter over 160ms from scale 0.97, opacity 0 and a −8px vertical offset (+8px when placed above the trigger), using `cubic-bezier(.16, 1, .3, 1)`. The transform origin follows the trigger. This applies to selector, calendar, time and action-menu popovers.
- **Dialogs:** grow from the centre over 160ms, from scale 0.97 with a fade, using the popover curve. The scrim fades with them.
- **Tooltips:** grow from the edge nearest their control over 160ms, from scale 0.97 with a fade, using the popover curve.
- **Exits:** popovers, dialogs and tooltips leave by playing their enter animation in reverse. Popovers and dialogs ignore pointer input while leaving.
- **Press feedback:** buttons and field icon buttons scale to 0.97 while pressed, with a 100ms ease-out on press and release. A control that opens a popup returns to full size on release rather than staying pressed while the popup is open.
- **Hover and selection feedback:** the hover and pressed overlays on buttons, filter chips, list rows and timetable class blocks fade over 120ms. Chip fills, tab colours, field borders, menu options, calendar days and the borders of Handbook, module and feature cards change over 120 to 160ms. Controls the user drags or that move layout do not animate their colours.
- **Selection:** tab and icon-tab indicators slide and resize over 180ms. Checkbox fills take 160ms, the calendar focus frame 140ms, and time-wheel mouse-wheel and key steps 160ms.

## Icons

Keyline is the icon pack. Import icons straight from `@keyline-icons/react`, and filled variants from `@keyline-icons/react/fill`. Pass `size` on every icon; Keyline's default stroke width of 2 is used everywhere.

```tsx
import { Home, Plus } from '@keyline-icons/react';
import { Home as HomeFill } from '@keyline-icons/react/fill';
import { Button } from './components/Button/Button';

<Button icon={<Plus size={16} />}>Add task</Button>
<Home size={20} aria-hidden="true" />
<HomeFill size={20} aria-hidden="true" />
```

| Usage | Keyline icon |
|---|---|
| Home | `Home` |
| Calendar, date picker | `Calendar` |
| Timetable, Manual timetable | `CalendarClock` |
| Notes | `Notebook` |
| Handbooks, New Handbook | `Book` |
| More apps, Components | `GridSquares` |
| Edit timetable, Edit module, Edit classes | `SquarePen` |
| Modules | `LibraryBig` |
| Theme | `SunMoon` |
| Sync now | `RefreshCw` |
| Disconnect | `LogOut` |
| Welcome steps | `ArrowLeft`, `ArrowRight`, `Check`, `RefreshCw` |

- **Sizes:** 20px in buttons unless a button sets another size, and in fields, the sidebar and icon tabs; 16px elsewhere by default, such as status badges; 24px in the app view's bottom navigation and navigation rail.
- **Filled variants:** the active sidebar, bottom navigation and navigation rail destinations and selected icon tabs use the icon's Keyline fill variant.

## Components

### Button

`src/shared/components/Button/Button.tsx` has four variants that share interaction and layout: `primary` (filled), `tonal`, `plain` and `outline`.

| Property | Default |
|---|---|
| Height / icon-only side | 40px |
| Horizontal padding | 20px for text-only; icon-bearing buttons use the vertical icon inset on the icon edge (8px by default) and double that on the text edge (16px); 0 for icon-only |
| Vertical padding | 8px plus 2px border per side |
| Corners | Height × 3/8 (15px) for every variant |
| Label | Google Sans 600, 14 / 20px |
| Icon size / stroke / gap | 20px / 2px / 8px |
| Outline | 2px solid button foreground |
| Other borders | 2px transparent |
| Tonal background | Button colour in surface, 18% in light and 24% in dark |
| Hover / pressed overlay | 8% / 14% of the foreground colour |
| Keyboard focus | 2px focus ring, 3px offset |
| Disabled | 38% opacity |
| Shadow / press | No shadow; scales to 0.97 when pressed |

- **Colour:** fills use `--primary`, and text/tonal/outline foregrounds use `--primary-foreground`. A custom `color` sets both for that button, and `onColor` sets the label colour on filled buttons. Light custom fills may need a dark `onColor` for contrast.
- **Layout:** icons stay at the left or right content edge inside the button padding. At the default 40px height, a 20px icon has 8px padding plus the 2px border on each outer side, matching the navigation buttons; custom heights or icon sizes keep equal vertical and horizontal icon insets. The opposite, text-only edge has twice the icon-edge padding, mirrored for a right-side icon. Text fills the space between the icon slots and supports left, centre (default) or right alignment independently of the icon position. Buttons fit their content by default and reserve space only for the icon that is present, with no balancing slot on the opposite side. An explicit width lets the text fill the remaining space. With an explicit width, centred text is centred on the whole button as if the icon were not there; when the width is too short for that, the label first moves away from the icon and only then truncates. When space is tight, the label truncates with an ellipsis. The full label stays the accessible name.
- **API:** `variant`, `color`, `onColor`, `height`, `width`, `padding` (horizontal), `fontSize`, `iconSize`, `iconPosition`, `iconOnly`, `textAlign` (`left`, `center` or `right`) and `expandTouchTarget`. Numbers are pixels; strings are CSS lengths. Icon-only buttons need `aria-label` or `aria-labelledby`.
- **Icon-only appearance:** `iconOnly` uses the shared square icon-button layout with any variant, such as a transparent `plain` button. An accessible name is required.
- **Pending state:** a spinner replaces an existing icon. On text-only buttons, it overlays the label without reserving icon space; the accessible name and content width are preserved.
- **Touch target:** `expandTouchTarget` enlarges the hit area, measured from the button's outer edge, to 48px on coarse pointers and in the app view. Use it only where nonoverlapping space surrounds the button out to 48px: 4px at the default 40px, 10px at 28px.

### Form fields

`TextField`, `SearchBar`, `Selector`, `DatePicker`, `DateRangePicker` and `TimePicker` are in `src/shared/components/Fields`. Fields and search bars have no outer margins; their parent layouts own surrounding spacing. Components field samples have no wrapper padding. Every date field and calendar uses day/month/year order (`dd/mm/yyyy`, with leading zeros), set once for each view's root.

| Property | Default |
|---|---|
| Single-line height | 52px |
| Content font | Google Sans 16px |
| Corners | Height × 3/8 (19.5px) |
| Content inset | 16px inside the 2px border |
| Label | [Title case](#typography), 12 / 16px, grade 100; aligned with the content |
| Fill / content | `--surface` / `--text-primary` |
| Placeholder | `--text-placeholder` |
| Label and help text | `--text-secondary`; the label turns `--primary-foreground` when focused |
| Border | 2px `--border-control`; `--text-secondary` on hover; `--focus-ring` on focus |
| Invalid | `--error` border, label and message (overrides hover and focus) |
| Field icons | 20px, 2px strokes |
| Picker/clear icon buttons | max(48px, field height − 4px) square |
| Supporting text | 12 / 18px, shown only when present |

**Search bar:** the single-line field's height, corners, fill and borders, with no label: a 20px `Search` icon in `--text-secondary` at the start, 12px before the text, the placeholder (such as Search files) as its prompt and accessible name, and once something is typed a `X` clear button named Clear search at the end, sized like the other clear buttons. Escape clears it too.

- **Floating label:** the label straddles the outline. Its upper half matches the surrounding colour (`--field-surrounding`, which defaults to `--background`) and its lower half matches the field fill. Surfaces that hold fields, such as Dialog and the bottom sheet, set `--field-surrounding` to their own fill, so features never set it.
- **Required and optional:** fields are required by default. Optional fields show "(Optional)" after the label.
- **Help and errors:** help text comes from `description`. Errors come from `isInvalid`/`errorMessage` or React Aria validation, and replace the help text. Empty supporting areas collapse completely.
- **Icon buttons:** nested picker/clear buttons use the field radius minus 2px (17.5px), so their corners stay concentric. On hover they fill with `--primary` and the icon turns `--on-primary`. By default the icon is `--text-secondary`.

#### Popovers

- **Surface:** 8px padding, a 2px `--border` outline, `--surface-raised` fill and a `--shadow-color` shadow.
- **Radius:** the outer radius matches the field (19.5px). Inner items use the outer radius minus the padding (11.5px).
- **Text:** all popup text follows the field's font size. `useFieldPopoverStyle` forwards the radius and font size into the body portal.
- **Width and placement:** selector popups match the trigger width. Date and time popups fit their content, align to the field's right edge (`bottom end`) and stay within the viewport.
- **Rows and options:** rows and calendar cells have 4px gaps. Selected options use `--primary` with `--on-primary` text, hover uses `--primary-subtle`, and focus uses `--focus-ring` (`--on-primary` on a selected option).
- **Behaviour:** the selector chevron rotates 180° while open. Escape and outside clicks dismiss the popup, and focus returns to the trigger.

#### Date picker

- **Input:** editable `dd/mm/yyyy` date segments, plus a Clear action when the field is optional.
- **Calendar size:** a grid of seven equal, square day cells with 4px gaps, 360px wide with 48px cells where that fits and shrinking with narrower windows, so it never scrolls sideways. The gaps belong to the nearest day's press area.
- **Day states:** today has a 2px inset `--primary` marker. The selected day is `--primary` with `--on-primary` text. Hover uses `--primary-subtle`. Weekday headings use `--text-placeholder`, and days outside the month use `--text-disabled`.
- **Focus frame:** keyboard focus is one 2px `--focus-ring` frame that slides between cells.

#### Date range picker

- **Input:** one label and one outline around directly editable start and end dates, displayed as `dd/mm/yyyy - dd/mm/yyyy` with leading zeros and tabular numbers. Same-day ranges repeat the date. Optional fields have one Clear action for the whole range.
- **Calendar:** React Aria's range calendar shares the date picker's size, navigation and focus frame. Select the start and end days; selecting the same day twice makes a one-day range. Selected corners facing a selected neighbour immediately above, below, left or right use 4px rounding, regardless of primary or tonal fill. Exposed corners keep the full day-cell radius; a same-day range has full rounding on all four corners. Range endpoints use the selected-day fill; intervening days use `--primary-container` with `--primary-foreground` text.
- **Narrow fields:** date segments stay on one line and scroll within the input if needed, keeping the calendar button available.

#### Time picker

- **Input:** 24-hour segments with minute precision; hours and minutes always use two digits with leading zeros, in both the field and wheels. The popup anchors to the whole field. `minuteStep` configures the minute wheel and the minute field’s Up/Down arrow keys, and defaults to 1; positive whole-minute intervals that divide 60 are supported, with invalid intervals falling back to 1. Typing remains precise to the minute. In the minute field, Up/Down add or subtract the interval, wrapping within the same hour without snapping typed minutes (for example, 09:07 becomes 09:22 with Up at a 15-minute interval). Page Up/Down in the minute field keep React Aria's 15-minute jump, and hour arrows retain their usual one-hour step.
- **Wheels:** two looping wheels (hour and minute), each 88px wide, with a 12px colon column and 8px gaps. Each wheel is a 3D cylinder with 48px rows, about 244px tall: five rows read clearly, their neighbours fade at the edges, and the centre row is selected.
- **Colours:** the selected band is `--primary-container`, and selected digits and the colon are `--primary-foreground`. Other digits are `--text-placeholder`. Headings (30px rows, grade 100) are `--text-secondary`.
- **Input methods:** each mouse wheel event moves one step. Touch and mouse dragging glide with momentum and snap to a value. Click, the arrow keys and Page Up/Down (five steps) work, typing digits jumps to a value, Left and Right move between the wheels, and Enter closes the popup. Hours wrap 23 ↔ 00; minutes wrap from the last available choice to 00 (59 by default, 45 for a 15-minute interval). Keyboard, mouse-wheel and touch selection use the configured choices.
- **Selection:** mouse-wheel and key steps commit before they animate, a click commits when its animation ends, and a drag commits on release and again where the glide settles. Opening the picker never sets or rounds a value. If a typed time falls between wheel choices, the wheel starts at the preceding choice; the typed value stays unchanged until a selection is made. Screen readers read the time from the field; the wheels' numbers are hidden from them, and each wheel is a group named Hour or Minute.

#### Multiline text

- **Size:** three rows initially, vertically resizable up to eight rows, scrolling beyond that. Corners match the single-line field (19.5px).
- **Resize cue:** a quarter-circle arc inset 4px from the bottom-right corner, with a radius 4px smaller than the field's (15.5px). It shares the outline's state colours. Native resizing stays enabled, and the stock Chromium grip is hidden. Check the cue in other browser engines.

### Selection controls

| Control | Geometry |
|---|---|
| Checkbox/radio indicator | 24×24px, 9px corners, 2px outline |
| Radio selected mark | 10×10px, 3.75px corners |
| Switch rail | 48×28px, 11.5px corners, 4px inset |
| Switch thumb | 20×20px, 7.5px corners |

- **Selected:** selected controls use `--primary`. Unchecked checkbox and radio indicators show `--surface` with a `--border-control` outline.
- **Checkbox:** the fill grows in over 160ms. The check mark sits outside layout, so toggling never shifts the row.
- **Switch:** the rail is `--text-secondary` when off, with a `--surface` thumb. When on, the thumb is `--on-primary` over `--primary`. The rail has no border or shadow.
- **Targets:** mouse targets are the visible bounds (24×24px, or 48×28px for the switch). Coarse pointers get 48×48px.
- **RadioGroup:** required and vertical by default. Horizontal groups wrap. Options are 12px apart; on coarse pointers their 48px targets sit 4px apart.

### Tabs

- **Shape:** all tabs share one split-button style. Segments have 4px gaps and 8px corners, and only the group's outer corners use height × 3/8 (15px).
- **Equal widths:** `equalWidth` makes every text tab as wide as the longest. In a container up to 480px wide the tabs fill the row instead: longer labels keep their width and spare space goes to the shorter ones first. The row scrolls when the labels still don't fit.
- **Outer spacing:** text tabs have no outer rail padding or segment margins; the containing page owns spacing around the component. Icon tabs keep their rail geometry below.
- **Inactive segments:** `--surface` with `--text-secondary` labels. Hover uses `--primary-subtle`.
- **Selected segment:** `--primary` with `--on-primary` text by default. The optional `error`, `info` and `success` tones use that colour's foreground token as the fill, with `--on-primary` text in light mode and `--background` text in dark mode.
- **Indicator:** one active background slides and resizes between segments over 180ms, including its corner radius and colour. Labels never move or change width.
- **Selection fallback:** a missing or disabled selection falls back to the first enabled tab. Controlled owners reconcile their own key.
- **Touch targets:** 48px on coarse pointers, without overlapping neighbours.

### Icon tabs

`<Tabs iconOnly>` shows each tab as its icon: a single-selection tablist.

- **Geometry:** a 40px-tall `--surface` rail with 15px corners, 4px padding and 4px gaps around 32×32px segments with 20px icons. A segment's corners are the rail's less its padding, 11px, so the two stay concentric.
- **Colours:** the selected segment is `--primary` with an `--on-primary` icon. Inactive segments are transparent with `--text-secondary` icons, and hover uses `--primary-subtle`.
- **Icons:** each option needs an icon and an accessible label. `selectedIcon` supplies the filled artwork.
- **Overflow:** any number of options can be added. The rail scrolls horizontally rather than shrinking icons.
- **Touch targets:** coarse pointers extend each segment's hit area to the rail's full 40px height, and sideways to meet its neighbours without overlapping them; the rail itself keeps its size.

### Dialog

- **Size:** centred, up to 400px wide (small) or 720px (large). 24px padding and radius. Content scrolls within the viewport.
- **Header:** the title alone. Dialogs have no Close button; the footer dismisses them. The one exception is a dialog with no footer, the theme and week start choices, which has a plain X icon button at the end of the header, offset 8px outward like the footer.
- **Footer:** right-aligned with 8px gaps, offset 8px outward so the outer actions sit 18px from the dialog edges while content keeps 24px padding. On coarse pointers, footer buttons get 48px hit areas.
- **Footer actions:** every dialog uses the add-task pattern. The dismissing action is a plain button on the left (Cancel, or Close where there is nothing to decide) and the main action is the primary button on the right. A secondary action such as Edit is plain and sits at the left. Tonal and outline buttons are not used in dialog footers.
- **Destructive actions:** the action is a plain `--error` button on the left, and the safe choice (Cancel, or Keep editing) is the primary button on the right, so a quick Enter or tap keeps the data.
- **Dismissal:** Escape and clicks on the backdrop dismiss the dialog, and focus returns to its trigger. The owner can reject dismissal when there are unsaved changes.
- **Confirmation dialog:** the footer pattern above, with Cancel and Confirm; when destructive, a plain `--error` Confirm and a primary Cancel. Confirmations are dialogs in every layout.

### Bottom sheet

Used in the app layouts for quick input of one to three fields, such as renaming or a quick choice. Longer forms, such as adding a task or event, are pages.

- **Shape:** slides up from the bottom over the scrim, with a drag handle, 24px top corners matching the bottom bar, and the bottom safe-area inset. In wide app it is centred and up to about 640px wide.
- **Dismissal:** swipe the sheet down, tap the scrim or press Back; the scrim fades with the swipe. The sheet is built on React Aria's `Sheet`. While the owner refuses dismissal, for example with unsaved changes, swiping, the scrim and Escape leave the sheet open. Focus returns to the trigger.

### Action menu

- **Trigger:** an icon-only button showing a 20px Keyline `MoreHorizontal` icon, 40px by default, 32px small or 28px compact (the [status badge](#status-badge-and-inline-notice) height) with the same 48px touch target. It is tonal by default; the plain style is a transparent `plain` button in `--text-secondary` that shows only the hover and press overlays, for places where the trigger sits beside other content. Task cards use the plain, compact trigger.
- **Popup:** sized to its content, capped at 320px and the viewport width minus 32px, so edge positioning does not squeeze labels during opening. It has 8px padding, 16px outer and 8px inner radius, rows at least 48px tall, and a `--shadow-color` shadow. Destructive items use `--error`.

### Tooltip

- **Use:** names an icon-only control or gives the full text of one that is cut off. It never holds anything that can't be reached another way, because touch doesn't show it. Every tooltip uses this component, never the browser's own.
- **Shape:** a `--surface-raised` box with a 2px `--border` outline, 15px corners and 8px × 12px padding, up to 240px wide, wrapping longer text. The label is in `--type-compact`; an optional second line in `--type-support` and `--text-secondary` holds details.
- **Timing and placement:** opens after 350ms of hovering, or at once on keyboard focus, above its control by default and 8px away. Pressing the control or Escape closes it.

### Conflict indicator

Marks an item with [conflicting changes](CONFLICT.md#2-structured-field-conflicts). Behaviour is in [Conflicting changes](PRODUCT.md#conflicting-changes).

- **Dot:** a 10px circle in `--attention` with a 2px ring in the colour of the surface behind it, on the top end corner of the control that leads to the item's details. It never blocks pointer input or moves the content around it.
- **Task and event rows and cards:** the dot sits on the action menu button, and Review is the menu's first item, in `--attention`.
- **Calendar chips:** no dot; the accessible name and tooltip mention the conflict.
- **Details:** a warning inline notice above the fields reads "Changed on two devices." with a plain Review button.
- **Review changes:** a large dialog in the web view and a bottom sheet in the app view. The versions stand side by side as equal columns, like a choice of plans, each a 16px-cornered card naming its device and when it changed, then each conflicting field under its label. Fields line up across the columns, which are at least 232px wide when side by side. When the available width cannot fit two columns, the cards stack vertically and fill the available width. The version shown now has a Current info status badge at the top right, with the device title vertically centred beside it, and starts selected; the selected card has a `--primary` outline and `--primary-container` fill. The footer has plain Cancel and primary Confirm.

### Status badge and inline notice

- **Status badge:** compact and tonal, with an icon and a label. 28px nominal height, 10.5px radius (height × 3/8), a 16px icon 4px from its label, and 4px padding on the top, bottom and left with 8px on the right inside a 2px transparent border, which places the icon 6px from the edges. Semantic tones use their `*-container` background with the tone colour. Neutral uses `--neutral-container` as its fill with `--text-primary` text.
- **Inline notice:** unboxed, with a 20px tone-coloured icon, a `--text-primary` body, an optional title and an optional action. The action sits at the end of the message by default, wrapping below only when the line runs out of room. A title stays grouped with its body. The owner chooses the announcement behaviour (off, polite or assertive).

### Toast

- **Use:** short confirmations that need no decision, such as a save or a move to the bin, and failures of an action whose page may be gone. Page states, form errors, setup warnings and the Manual timetable editor's Restore stay inline.
- **Shape:** an [inline notice](#status-badge-and-inline-notice) on `--surface-raised` with a 2px `--border` outline, 20px corners and the popover shadow, up to 400px wide, with a plain Close icon button at the end and an optional plain action.
- **Position:** any of six: the top or bottom of the screen, at the left, centre or right. The default is bottom right in the web view and bottom centre in the app view, above the bottom bar and its Add button. A narrower window gives every toast the full width less 16px at each side. Toasts sit above dialogs, which stay open while a toast is used.
- **Stacking:** up to three show at once, the newest nearest the edge, 8px apart. Older ones return as newer ones close.
- **Timing:** 6 seconds, or 10 with an action; an owner can keep one until it is closed. Hovering or focusing the stack pauses its timers. Pressing the action closes the toast.
- **Keyboard:** F6 moves focus to the stack, and closing the last toast returns focus to where it was. Each toast is announced when it appears.
- **Motion:** enters and leaves like a [popover](#shape-and-motion), from the edge it sits on, while the others slide into place.

### Filter chips

- `FilterChips` is a labelled group of toggles, supporting single selection (at most one active) or multiple selection (independent toggles). Groups allow clearing selection unless the caller requires a selection with `disallowEmptySelection`; controlled and uncontrolled selections are supported.
- Chips use a 32px minimum height, 12px corners, 16px icons, a 6px icon-to-label gap, and 6px top, bottom and left padding with 10px on the right, inside a 2px transparent border. Labels use `--type-badge`. An inactive chip shows `Circle`, `--surface-strong` fill and `--text-primary` text; an active chip shows a plain `Check`, `--primary-container` fill and `--primary-foreground` text.
- Groups wrap with 8px gaps. Touch layouts add vertical space for 48px targets. Keyboard focus uses a 2px focus ring; single selection exposes radio checked states, while multiple selection exposes toggle-button pressed states. Groups have accessible labels. Disabled chips cannot be changed.

### Spinner and progress bar

- **Spinner shape:** an open rounded-square stroke, 16px by default with a 2px stroke. It rotates once per second while the stroke grows from 18% to 75% of the perimeter and back over 1.6s.
- **Reduced motion:** the spinner shows a static 60% stroke.
- **Spinner use:** a standalone spinner needs an accessible label. In a pending button it fills the icon slot.
- **Progress bar:** an 8px track with 4px corners, `--primary` fill on a `--primary-subtle` track. A missing, non-finite or invalid value renders as indeterminate rather than inventing progress.

## Tasks

### Task card

Holds one task in lists and the board. Compact calendar cards follow [Calendar](#calendar).

- **Shape:** a `--surface` card with a 2px `--border` outline and two 28px rows 4px apart, padded 8px except at the start, where the content sits 14px past the strip. A 20.5px strip down the start edge, as wide as the corner radius, shows the module colour; General uses `--border-control`. The menu's touch target reaches the card edge, so the card does not clip its content.
- **Corners:** 20.5px, concentric with the status badge and menu button: their 10.5px radius plus their 10px inset (2px border and 8px padding). The height × 3/8 rule is for fixed-height controls; a card's height follows its content, so it takes its corners from the controls it holds.
- **Outer spacing:** no extra wrapper padding around the card. Its list uses a default 4px gap between task and event cards; the card retains its internal content padding.
- **First row:** the task title in `--type-heading`, on one line with an ellipsis, and a plain [action menu](#action-menu) at the end, with Edit, Move to each other status, and Delete.
- **Second row:** "module · type" in `--type-support` and `--text-secondary`, using the module code or, without codes, the module title, and General for unassigned tasks. It truncates first. The deadline [status badge](#status-badge-and-inline-notice) sits at the end of the row, below the menu, lined up with the menu button.
- **Deadline badge:** "Today" or "Tomorrow" with the time ("Today, 23:59") when the deadline falls on the viewer's current or next calendar day, otherwise the weekday, date and time ("Fri 11 Dec, 23:59"), with the year added when it is not the current year. A task without a deadline has no badge. Tone and icon show urgency:
  - more than 3 days away: neutral, `calendar` icon
  - due within 3 days: warning, `Clock` icon
  - overdue: error, `CircleAlert` icon
  - done, whatever the deadline: success, `CircleCheck` icon. The card has no separate status badge.
- **Event card:** the same layout, with "module · Event", Edit and Delete in its menu, and a badge showing the event's [dates](PRODUCT.md#events): upcoming is neutral with the `Calendar` icon, ongoing is info with `Clock`, and ended is success with `CircleCheck`. The calendar's day view uses the short dates.
- **Accessibility:** the card is labelled by its title, and the deadline badge's accessible text names its state ("Due soon", "Overdue", "Done").

### Task row

- All tasks and Due soon use `TaskRow`: an unboxed row with no background, outline or rounded corners, following the settings list rows. Rows use the shared [list-row minimum](#layouts), 8px vertical and 4px horizontal padding, and 2px `--border` dividers between rows. Settings list rows also use 2px dividers.
- An 8px-wide, 32px-high module-colour marker sits on the left, with 3px rounding on all four corners; General uses `--border-control`. Wide containers align title, module, type, date, status and menu in columns, giving the title flexible space. Narrow containers use a two-line summary on the left (title above module/type), with the plain date indicator and menu vertically centred on the right. The separate status text is visually hidden there but remains in the accessible description. Dates use plain text with urgency icons and semantic colours, without a filled badge, using `dd MMM, HH:mm` (for example, `07 Dec, 09:00`); undated tasks say No deadline. Wide rows show the saved task status explicitly, even without a date. Keep the task card's urgency announcements and accessible actions; truncate titles/module names before restricting dates or menus.
- Event rows use the same layout with plain dates, automatic status text and their own menu, showing the [short dates](PRODUCT.md#events) while retaining the full date range for screen readers. Cards and calendar chips keep their own presentation.
- Share the settings list row's interaction surface: a 6% current-colour hover wash and 12% pressed wash, inset 2px vertically and extended 8px horizontally with 12px corners.

### Tasks page

- Use the full page width. Above the status tabs, show Sort by and Filter controls in that order, using [FilterChips](#filter-chips), with 4px horizontally between chips, 32px between groups and 20px when wrapping to another row. Keep the standard chip row spacing and touch padding. The sort group has one tonal icon button beside it, 32×32px with 12px corners and a 16px up or down arrow, matching the chip height. There is a 12px gap before the button, and it wraps below when space runs out. Status tabs use the standard [Tabs](#tabs) layout with equal widths.
- Filter contains two stacked chip groups: task types including Event on top, modules below. Each stays on one line and scrolls horizontally, with unbroken chip labels and space for touch targets and focus rings.
- Filter and sort labels have an 8px gap before the chips. Where chip groups include 8px vertical padding, labels have no bottom margin; elsewhere labels supply the gap with an 8px bottom margin. The filter label reads Filter without helper text.
- Task and event rows form one continuous list below the tabs, with no outer card. Add and Edit share their form presentation: a large web dialog with 8px above the fields, no header Close button and a footer with plain Cancel and primary submit; an app page in a centred column up to 688px wide with its page heading following the shared layout rule and a right-aligned submit action padded 4px inside the form. The app edit form replaces the list and toolbar, keeping navigation available.

### Task details

- Use the shared large dialog (up to 720px) in the web view and bottom sheet in the app view, titled Task details, without a header Close button. The body shows labelled Title, Module, Type, Deadline and Status fields, with the full task title wrapping in normal body typography, aligned to the container's content padding without an extra inset. Module shows its code and name when available, separated by ·, or General for an unassigned task. Status uses single-selection FilterChips for Pending, Ongoing and Done with the saved status selected.
- Event details use the same layout, titled Event details, with labelled Title, Module, When and Status text and Description when there is one.
- **Files:** after the labelled fields, a Files heading in the same `--text-secondary` label type as the field labels, with a plain Add file button (`Plus`) at the end of its row, then [file rows](#file-list) whose menus hold Open, Download and Remove from task (or event), or "No files linked" in `--text-secondary`. Add file opens the [checklist dialog](#file-list) titled Add files, with a tonal New file button (`Plus`) at the start of its footer.
- The footer has a plain red Delete action with a bin icon at the start, with plain Edit followed by primary Close grouped at the end. Close, Edit and the form's submit action use the default content-sized Button without a forced width. Editing uses the presentation described under [Tasks page](#tasks-page); behaviour is in [Task details](PRODUCT.md#task-details).

## Calendar

- The month toolbar sizes its heading slot to September and the displayed year, with tabular numerals, keeping the navigation arrows stationary across month changes. Plain Previous month and Next month icon buttons sit 4px apart. A square outline Today button shows today's day number, with Today as its accessible name. Keep Today on the same row at phone widths; the heading can truncate when needed. Use the shared control sizes, spacing and typography.
- In the wide grid, each cell has a 28px tonal plus button beside its date, matching the TaskCard menu button. Reveal it while the cell is hovered or the Add button has visible keyboard focus; focusing a chip or “+N more” does not reveal it. Hide it in narrow layouts. Its capture behaviour is described under [Add task or event](PRODUCT.md#add-task-or-event).
- Chips in the wide grid are buttons with a pointer cursor, a subtle hover treatment and a visible keyboard focus outline. Narrow chips are previews; opening behaviour follows [Calendar](PRODUCT.md#calendar).
- The grid fills complete weeks, including previous- and next-month dates in the leading and trailing cells. Adjacent-month dates use secondary text and their deadline content is muted, with a short month label at the boundary where space allows. Their cells keep the same background as other dates in their column. Saturday and Sunday cells use `--schedule-band`, shared with the timetable's lighter bands so one token controls both. Weekday headings sit above the outline in the schedule heading style.
- **Shared schedule frame:** the calendar and the [timetable grid](#timetable-grid) use one frame so they match side by side: a 2px `--border` outline with 20px corners (`--schedule-corner`), a 30px heading row (`--schedule-header`) in `--type-badge` and `--text-secondary`. Headings start 8px in from their column; narrow calendar headings are centred over their dates.
- Internal dividers are clipped to the outline's curve. Day cells have 4px padding and 2px dividers. Dates are 28px high, level with the Add button, close to the top start corner. Today has a 2px `--primary` whole-cell outline and its label uses `--primary-foreground`, with no tonal fill; weekend shading remains visible. Selection uses a gray outline aligned to the same grid boundaries, and today's blue outline takes priority when both apply. Keyboard focus uses the same cell boundaries and corner curves as selection, in blue. Selected corner cells follow the same outer curve. In weekly view the first and last cells follow both corners at their end of the row, and weekend shading stays inside the continuous frame and cell outlines.
- **Chips:** tasks and events share one chip in the full module colour with `--on-module` content and no outline: the title in 12px semibold, then the time in 10px; General uses the slate module colour. Chips in the wide grid are 20px high with 7.5px corners, 2px apart. A task leads with a 12px icon inset 4px from the top, bottom and leading edge: `Circle`, `CircleCheck` when done or `CircleAlert` when overdue; an event has no icon and shows its start time on the day it starts. Titles truncate before the time. The full title, module, urgency or status, and time are in the accessible name and tooltip.
- **Event chips across days:** an event keeps one lane for the whole week, above the day's tasks, and reaches over the cells between its first and last day. Every row segment keeps all four corners rounded, including where it continues into another week. Events entirely in an adjacent month are muted.
- **"+N more":** a day shows as many lines as its cell holds, at least three in the wide grid and one in Expanded month. When something is left out, the last line is "+N more" in `--text-secondary`. The number of lines comes from the Expanded month's height, so a swipe never changes which entries are shown.
- The calendar follows the shared window breakpoint: narrow below 840px, wide from 840px. Each view's page passes the narrow option from the shared hook. Wide month chips and direct opening stay consistent at every wide width; the calendar has no separate width breakpoint.
- Narrow Expanded month uses chips 18px high with 4.5px corners and 2px padding, showing only a 10px title, clipped at the end without an ellipsis. Month rows share the available height equally.
- Narrow Month and day gives roughly half the available calendar section to a shorter full-month grid; Week and day keeps one week row at the same height as a row in Month and day for that month and viewport. Both show plain module-coloured lines without text, plus a `--border-control` line for entries left out, and reserve the remaining space for the inline day. Collapsed chips are 4px high. Keep date numbers in their normal text style; selected cells use a secondary-text-colour boundary, with the bottom edge aligned to the row divider. Task cards align with the day section without an extra outer inset.
- The app has no visible divider, state label or expand/collapse buttons. During a swipe the month, week rows, deadline previews and inline day resize together with the finger, up to one state from where it started. On release they settle in 240ms. Between Month and day and Expanded month, the day list keeps its Month and day height and slides below the clipped calendar area instead of shrinking into a scrollable sliver. Between Month and day and Week and day, the month grid keeps its row heights and 2px dividers while sliding the selected week to the top behind a shrinking, rounded outer clip. The two dividers beside the selected week fade as they meet the outer frame, retaining their 2px width. The weekly row and every row in Month and day use the same height calculation; rows do not fade or gain their own rounded corners. With reduced motion, nothing follows the finger and the new state appears at once.
- The app exposes a selector with the three named choices to assistive technology and reveals it on keyboard focus. Narrow web has no selector and no swipes.
- The Calendar page fits the viewport in both views and has no page-level scrolling, and day cells never scroll. Month rows share the available height. A wide week grows to fit its chips, up to three lines when the window is short; if the month then can't fit, the grid scrolls below its fixed weekday headings. The app view clears its navigation.
- Expanded month's day view uses the shared bottom sheet, with a short date heading (13 Dec 2026) and plain previous/next-day arrows 4px apart on the same row. Show standard event cards, then TaskCards, in a vertically scrollable section, with enough room below the heading and above the fixed footer. The footer has plain Add with a plus icon followed by primary Close; both use content width. Inline days show a two-digit day number in page-title type followed by the weekday in compact supporting type, with the complete date as the accessible heading name and Add beside it and no Close action. Use the standard details content for an opened card, with Back to day. Behaviour follows [Calendar](PRODUCT.md#calendar).

## Handbooks

### Handbooks page

- A web sidebar destination and an app view More shortcut. The page has a New Handbook button, then a grid of Handbook cards, latest start date first, at least 360px wide so a suggested name and the Current badge share a line, that drops to one column when narrow.
- **Date ranges:** a spaced hyphen, with the year written once and a repeated month dropped: 3 Aug 2026 - 10 Jan 2027, 21 Nov - 5 Dec 2026, 19 - 27 Sep 2026.
- **Card:** a `--surface` card with a 2px `--border` outline, 20px corners and 16px padding. It shows the Handbook name with a Current info badge on the open Handbook (below the name when both don't fit on one line), the school and year of study (NUS · Year 2, Secondary 3), the timeline and its modules, 12px apart. The whole card is one button.
- **Timeline:** an 8px `--surface-strong` line for the Handbook period, with teaching in `--primary`, special weeks in `--warning` and a 4px `--text-primary` marker on today. The start and end dates sit below its two ends. A Handbook without both dates has neither.
- **Modules on the card:** up to three labels, each in its module's colour with `--on-module` text, then "+2" for the rest, or "No modules yet". Screen readers also hear how many there are.
- **Details:** pressing a card opens a dialog in the web view and a bottom sheet in the app view, titled with the Handbook name. Under the title, a secondary line names the school, year of study and academic period (NUS · Year 2 · Semester 1), or the school level and year (Secondary 3 · 2026). A Dates section lists Handbook, Teaching and each special week under the school's name for it; a Modules section lists module labels, or "No modules yet". Its footer has Edit at the start, then Cancel and Switch at the end; the open Handbook's details have Edit and Close.

### Edit Handbook

- A form page in the app's navigation, opened from a Handbook's details; the web sidebar keeps Handbooks current. It starts with the Handbook's summary line, then Handbook Name, the Handbook and Teaching Period date pairs and a Special Weeks section with setup's date fields and errors. Its footer has a plain Cancel button and a primary Save button; Cancel asks before discarding changes ("Discard your changes?", Keep editing and Discard), and Save returns to Handbooks.
- Period sections have 28px between their content and each 2px divider. The last period has no bottom inset, leaving the form's 28px gap to separate it from Special Weeks.

## Modules

### Modules page

- A web sidebar destination after Timetable and an app view More shortcut. Without a Handbook it shows the usual Create Handbook prompt; while timetable setup is incomplete it shows the setup warning. General's card follows either one.
- **General card:** a full-width button above the module cards, filled with the slate module colour, with 24px corners, 24px padding and a minimum height of 112px. General is in page type with "Anything without a module" below it in support type, and the unfinished count ("3 to do" or "Nothing to do") is at the end in heading type. There is no class count.
- **Card:** a `--surface` card with a 2px `--border` outline and 20px corners, at least 100px wide so three fit across a phone, and at least a sixth of the content width in wider windows. A cap in the module's colour, with `--on-module` text, holds the code in heading type and the title on one line below it, cut off with an ellipsis; without codes it holds the title alone. Under the cap, the class count is centred in support type. The whole card is one button.

### Module page

- A page with a centred form-width body and no duplicate shell header; the web sidebar keeps Modules current. Its heading band follows the shared [content-width rule](#layouts). It starts with a band in the module's colour with 24px corners and 24px padding, holding the code as the page heading in page type, vertically centred beside an Edit plain button at the right. The title spans the full band content width below that row. The heading keeps its 24px top and left inset. Focus moves to the heading when the page opens.
- **Classes:** a Classes heading with a tonal Add class (`Plus`) or Edit classes (`SquarePen`) button at the end of the same row, then each class's summary line as in the Manual timetable editor, or "No classes yet."
- **Tasks:** a Tasks heading with a tonal Add (`Plus`) at the end, then the Tasks page's status tabs and [task rows](#task-row). In the app view, editing one replaces the whole page with the form.
- **Files:** a Files heading with a tonal Add file (`Plus`) at the end, then the [file list](#file-list).
- **General:** the same page with a slate band reading General and "Anything without a module", without Edit or Classes.
- **Edit module:** a dialog in the web view and a bottom sheet in the app view, with Module Code (where codes are used), Module Title and the colour swatches. Its footer has a plain Cancel and a primary Save; a duplicate code or title shows as an error at the top.

## Notes

### Notes page

- **Overview:** one toolbar above both module folders and unassigned files, with Search files, one Grid/List [icon-tab](#icon-tabs) switch and Add file/folder actions, vertically centred at their original sizes. There are no type chips or separate Files heading. Grid is the default for the whole overview. Folders and unassigned files have no section divider. Grid has a 16px gap between the groups; List flows continuously. List folders use the same collection-row component as files, with a module-coloured filled `Folder` icon, code and title, and file count; there is no General folder tile. Search scope is in [PRODUCT](PRODUCT.md#files).
- **Folder grid:** the actual filled Keyline `Folder` icon in the module colour, with the module title on its front in `--on-module`, limited to two visible lines, and the code close beneath the icon. The file count sits inside the lower-right corner, in a separate layout row so it cannot overlap the title. A module without a code puts its title inside; a module without a title puts its code inside without repeating it underneath. The complete name and count remain in the button's accessible name. Each folder is one button, without a surrounding card. Folder tiles match the 176px file grid tracks and 16px gaps, shrinking only when the container is narrower. Folder and file tiles share a 20px hover/press radius and an overlay contained within their interactive bounds, independent of stylesheet load order.
- **Folder page:** a full-width page with no duplicate shell header, keeping Notes current in the navigation. The folder's name is the page heading in page type and takes focus on arrival, followed by the [file list](#file-list). A module that was deleted shows an info notice with Show notes.

### File list

- Add file is a tonal button with `Plus`; it shows a spinner while files save. In the web view the whole list is a drop target, outlined with a 2px dashed `--primary` line while files are dragged over it.
- Once a folder has files, a Search files [search bar](#form-fields) and multi-select [filter chips](#filter-chips) (PDFs, Images; no selection shows every file) sit above the rows. Inside Notes folders, search, type filters, Grid/List and file/folder actions share one vertically centred toolbar when space permits, retaining their original component sizes. Narrow containers put search on its own row and wrap the remaining controls beneath. "No files yet" and "No files match" are in `--text-secondary`.
- **Row:** the shared [list-row minimum](#layouts), growing for wrapped metadata, with a 2px `--border` line below; `FileText` or `FileImage` in `--text-secondary`, the name on one line cut off with an ellipsis, with size, added date and links/availability/transfer details aligned in separate columns in wide containers. Narrow containers and tiles put these details below the name in label type, separated by " · ". Details include how the contents stand when there's something to say (Not on this device, Downloading 40%, Waiting to download, Waiting to upload, Waiting for Wi‑Fi, Uploading 40%, Upload failed, Not enough space to keep offline, Couldn’t download correctly), then a 14px `CircleArrowDown` in `--text-secondary`, named Available offline, when the file is kept offline. A file with links adds "1 link" or "2 links" after the added date. `CloudOff` is never used for it, because it means not synced. Rows sit in one React Aria grid, named Files (Linked files in details), that takes one Tab stop: Up and Down move between rows, Enter or a press opens the file, with the row hover and press tint and a 2px `--primary` focus ring, and Right moves to the plain [action menu](#action-menu) at the row's end. When a row goes, focus moves to the next row, or the previous one if it was last, or to Add file once none is left. The menu holds Open, Download (Save or share on Android), Link to…, Retry upload while an upload has failed, Make available offline or Remove offline access (left out while the folder is available offline), Rename and Delete.
- **Folder actions:** a plain action menu after Add file, holding Make available offline or Remove offline access for the whole folder.
- **Notes folder display:** Grid and List icon tabs share the toolbar described above. List is the default. Grid uses large `FileText`/`FileImage` artwork, up to two visible filename lines, the same full metadata and transfer/offline/link information, and the same Actions menu at the top-right of the artwork area. Folder and file tiles use the shared neutral hover/press overlay. File tiles keep a 176px width, shrinking only if the container is narrower, and stay within their grid tracks and the content width; their interactive bounds include the full overlay, with matching corners. Their menu uses a 32px icon button inset 8px from the top and right. Text has 16px left, right and bottom edge padding and 8px between the filename and metadata. The tile hover radius is 20px, concentric with the 12px button radius plus the 8px inset. It reads no file contents to create previews. File tiles use the existing React Aria collection's spatial arrow navigation; Tab reaches the focused tile's Actions button. Module/General page Files sections and linked files stay in List.
- **Checklist dialog:** Link to… and Add files use a dialog (web view) or bottom sheet (app view) with a [search bar](#form-fields) once there is something to choose, then a list that allows several choices: each row at least 48px, its name and below it in `--text-secondary` label type its detail ("CS2040S · Task", "General · Event", or "PDF · 681 KB"), with a 20px `Check` in `--primary-foreground` at the end when chosen. Typing filters by name and detail, ignoring case and accents; Up and Down move through the choices while the cursor stays in the search bar, and Enter or a press chooses or unchooses one (Space types into the search). Empty and no-match text are in `--text-secondary`, and a failed change shows an error notice at the top. Choosing saves at once, so the footer holds a filled Done button at the end and no Cancel.
- Problems adding or opening a file show as an error notice above the search field. An image opens in a large dialog (web view) or bottom sheet (app view) titled with its name, with Close; Rename opens a small dialog or sheet with File name, Cancel and Save. Download on mobile data? is a small dialog or sheet with the file's name and size, and plain Cancel and filled Download buttons.

## Account page

- One page for the web view's Account and the app view's More, using the full page width like other pages.
- **Wide pages:** from 760px of page width, the account sits in a 320px column with no card around it, its picture, name, status line and full-width button centred, and stays in place while the page scrolls. Beside it, a column up to 560px holds the feature tiles, Settings and Sync, so a row's value stays near its label. Narrower pages stack everything in one column.
- **Header:** a 96px rounded-square picture (36px corners) in `--primary-container` with the account email's first letter in `--primary-foreground` (a `User` icon when not connected), then the email or "Not connected" in `--type-title` and a `--text-secondary` status line: Synced, Changes waiting to sync, Syncing…, The last sync didn't finish, Google access has ended, or Everything stays on this device. Continue with Google (the [welcome page's](#welcome-page) Google button, at 40px) or a filled Reconnect button sits under them. Below 360px of page width the picture is 64px (24px corners) and the button takes its own full-width row under the picture and name.
- **Feature tiles (app view):** under a Features label, the shared feature tiles: a grid of tiles at least 96px wide, each a 56px icon square with 20px corners and a 2px `--border` outline, the icon in `--primary`, and the feature name below.
- **Rows:** grouped under a `--type-label` heading in `--text-secondary` (Settings, Storage, Sync), with no card around them and a 2px `--border` line between rows. Each row uses the shared [list-row minimum](#layouts): a 20px icon in `--text-secondary`, the label, a `--text-secondary` value on the right where it has one, and a chevron when it opens a choice. Hover and press tint the row. Disconnect uses `--error` for its icon and label. A row with a running action shows a spinner in place of its icon. A row that only shows information, such as Files on this device (`HardDrive`), has no tint, chevron or cursor change.
- **Storage:** Files on this device with its size, or its size and "· 640.0 MB available offline", and Clear downloaded files (`Broom`), whose result is a toast: Cleared 420.0 MB., Nothing to clear., or Nothing to clear. Files that aren’t in Google Drive yet stay on this device.
- **Theme, week start and file transfer choices:** a dialog in the web view and a bottom sheet in the app view, with radios for System, Light and Dark, Monday and Sunday, or Wi‑Fi only and Any connection, and a plain X in the header. Choosing one applies it and closes.
- **Sync results:** the last Sync now result, the merge offer with Merge and sync and Cancel, and errors sit under the Sync rows.

## Welcome page

- **Layout:** full screen, with an illustrated stage and a `--surface` panel. Wide windows put the stage beside a panel that grows from 360px toward 40% of the window and never exceeds 50%, with 40px horizontal padding and its content centred and capped at 400px; the stage fills the remaining space and runs under the panel's 32px rounded left corners. Narrow windows put the stage above the panel, running under its 32px rounded top corners, with the panel's content in a centred column up to 480px wide. Wide app and wide web look the same, as do narrow app and narrow web.
- **Panel:** the logo (40px) and "Moddue" at the top left, hidden on the first step and in narrow windows, and a Skip plain button at the top right, hidden on the last step. Then the step's title in `--type-page` and its text in `--text-secondary`, step dots (8px, the current one 28px wide in `--primary`), and the buttons. "Moddue" in the first title is the only text with a gradient, from `--primary` to `--secondary`.
- **Buttons stay put:** the text area keeps the height of the longest step, and space for the last step's legal line and two buttons is kept on every step. Buttons are 52px: a tonal Back icon button and a filled Get started or Next with an arrow; on the last step, Continue with Google (white, with Google's official gradient G from [its branding guide](https://developers.google.com/identity/branding-guidelines#google-logo-in-the-sign-in-with-google-button), bundled as `public/google-g.png`, and border) and Continue on this device (outlined in `--border`). Any error sits above the legal line.
- **Stage:** each step has an illustration over its own background, an uncoloured echo of the step with a few faint splashes of module colour, under a slight darker tint:
  | Step | Illustration | Background |
  |---|---|---|
  | Welcome | The logo directly over the stage, up to 292px wide in wide windows and 220px in narrow windows, shrinking to fit the stage | A diagonal marquee of module, subject, school and term tags, with tags that enlarge with the stage to fill its rotated corners, identical repeated runs that grow to cover its width for a seamless loop and still, label-less tags above and below |
  | Deadlines | Three fanned task cards and a tick | A tilted wall of empty task cards |
  | Timetable | A week grid with classes, their labels shrinking with the grid | An empty week grid with tall gaps |
  | Sync | A tablet, laptop and phone in a triangle around the sync icon | Rings centred on the sync icon, cut along both upper diagonals into a Wi-Fi symbol |
  | Choice | A Handbook card with its dates and modules, an older one behind | A term timeline of teaching, recess, reading and exam weeks |
- **Motion:** every step's entrance lasts 800ms, with a 120ms stagger. The logo zooms in, the task cards are dealt, the classes drop into the grid, the devices orbit the sync icon a quarter turn and settle upright, and the Handbook card is dealt with its modules popping in. Only the sync icon keeps turning, and the marquee keeps scrolling. With reduced motion, nothing moves.

## Setup screens

### Handbook setup

- Full screen, without the sidebar, page header or bottom bar. The page's own heading names the flow, and the step heading names the current step. The flow title uses `--type-display` in web and wide app and `--type-page` in narrow web and app.
- A Handbook created from inside the app has a plain Cancel button on every step, aligned with the centred form area below the full-width flow title. First setup has none.
- Confirm periods and Special weeks have no divider above their footer actions. Dividers separate period sections or special-week rows only.
- Handbook and teaching periods each use two individual date pickers. Start and End are [paired fields](#layouts); special weeks use the shared date range picker.
- The [layout](#layouts) picks the stepper. Web and wide app use numbered steps with labels and short vertical connecting bars. Narrow web and app use the same numbered markers horizontally, with a connecting bar between each pair and no visible step labels. Both leave 8px between each numbered marker and its connecting bar, and expose the step names and current step to assistive technology.

### Timetable upload page

- The setup step's upload panel on its own page, in the wide form column. The title reads Set up timetable until the Handbook has a saved module and Update timetable after. It has no setup warning, sidebar entry or More entry; it is opened from the setup warning and the Timetable page's Edit.
- Enter manually instead leads on to the Manual timetable editor, whose row under the module sections holds a tonal Add module and a plain Upload or import (`ImagePlus`) button that returns here.

### Manual timetable setup

- One page of expandable module sections, with no stepper or separate review screen. The editor starts directly with the module sections, without a timezone field or a module/timetable summary heading; education level comes from the open Handbook. Done shows a spinner while the module saves, and a failed save keeps the draft with an error in that module. Removing a saved module uses a destructive confirmation dialog. Each module has its code/title and inline class fields; module details sit beside its class fields when the section has room and stack above them when it does not. Done collapses the section to its header and class summaries; Add module opens the next section.
- **Module header:** a full-width, 40px button with the module label, class count and a chevron, filled with the module's colour and `--on-module` text, or tonal before a colour is assigned. Sections are 12px apart, with no divider. Module fields sit flush with the header; only classes are inset, 10px from a 4px line in the module's colour. Collapsed class summaries start level with the header's text.
- Use shared selectors, text fields, time pickers, notices and buttons. Module creation has no colour controls; assignment follows [Academic structure](PRODUCT.md#academic-structure). Editing an existing module may show named colour swatches with a check mark for the selected colour. Module labels remain visible beside colours. The app’s primary colour is excluded from module colour choices and automatic assignment.
- Each class has a chevron header button reading as its summary does in the collapsed module, such as "Monday · 10:00–12:00 · Lecture", in both states; expanding reveals the labelled fields. Module detail fields and class fields use the Add task form’s 16px gaps, including paired fields. Remove class ends an open class's fields and Delete module starts the open module's footer, opposite Done; both are plain text buttons in the error colour. Removing a class moves focus to Add class. Add class stays within that module, so there is no repeated module selector. Weekly repetition is shown explicitly. Manual class start and end time wheels use 15-minute intervals.

### Timetable grid

- **Shape:** one row per day with hours across, scrolling sideways inside the page column. Monday to Friday always show; Saturday and Sunday show only when they have classes. Hours are the whole hours around every class, so the weekly view and Overall share them, widened when that week's exams fall outside. A week without classes (recess, reading, exams) shows its exams in a window of at least eight hours kept as near 09:00 as the exams allow, so a 19:00 exam leaves the empty hours in the morning rather than after it; with no exams the window is 09:00–17:00. Saturday and Sunday show only in a week (or in Overall) that has a class or exam on them.
- **Sizes:** at least 120px per hour, stretching so the hours fill a wider page; 88px day rows and a 30px hour header. Three-letter day labels ("Mon") sit in a 36px column outside the scrolling area, so they stay in view. The outline, its corners and the hour headings follow the [shared schedule frame](#calendar). Today uses `--primary-subtle` with its label in `--primary-foreground`. Inside it, 2px `--border` lines sit centred on each hour. Days have no lines between them: rows alternate between no fill and `--schedule-band`.
- **Class blocks:** 80px high when unsplit, filled with the module colour and `--on-module` text, 4px inside the outline and their row (4px apart when split) and 2px clear of the hour lines, with 14px corners (`--schedule-item-corner`), concentric with the frame: its 20px less the 4px inset and the outline. The first line shows the module label in bold, the class type and, for a class that doesn't run every week, its weeks (Odd Weeks); the module title follows when the module has a code, and the bottom line shows the location in bold, then the class group after a middle dot ("COM1-0208 · T03"). When space runs out the group is cut off first; screen readers hear it as "Group T03". Class types have no colours.
- **Clashes:** overlapping classes split the row into equal lanes (38px high for two lanes) and vertically centre their first line; the rest stays available to screen readers.
- **Current time:** a 2px `--primary` line across every row. On opening, the grid scrolls to centre it.
- **Views:** A bar above the grid is laid out like the [calendar's month bar](#calendar). The shared [icon tabs](#icon-tabs) (this week, all classes) choose Current or Overall. The bar is the same height in both views, so the grid never shifts. Current shows the week name in the title style over its dates in `--text-secondary`, plain Previous and Next icon buttons, the icon tabs, and a square outline Today button showing this week's code (W3, RC, RW, EX, HO or V). Overall shows its name over "All weeks" with no arrows; its Today button keeps its normal look but does nothing. The title area is as wide as the longest title the bar can show, so the buttons never move. The icon tabs sit beside Today in the same line as the week; only where the bar is under about 330px wide do they move to a row of their own above, at the right, with the week and Today in one line below. A Handbook without dates has only Overall, with no icon tabs, arrows or Today button. In a non-teaching week without exams the grid sits at 40% opacity under a centred title-style "No timetable during …" message; a week with an exam is not dimmed. Away from today's week there is no today tint or current-time line. An exam is a block like a class, with the module code and "Exam" on its first line.
- **Header action:** a tonal button with a pen icon labelled "Edit" (named "Edit timetable" for screen readers) at the right of the page header; it opens the timetable upload page.
- **Class details:** each class block is a button. It opens a small dialog in the web view and a bottom sheet in the app view, titled with the module label, listing the class's details as label and value rows, with a plain `--error` Delete and a primary Edit in the footer. Delete opens a destructive confirmation dialog. Edit opens the class in a small dialog in the web view or a bottom sheet in the app view, titled with the module label, with the Manual timetable editor's class fields (Weekday, Repeats, Start and End Time, Location, Class Type, Group) and a plain Cancel and primary Save in the footer; a refused save shows an error notice at the top.
- **Empty states:** with no Handbook or no saved classes, the page shows an info notice and one button below it (Create Handbook or Enter timetable) instead of the grid. While timetable setup is incomplete it shows only the setup warning.
- **Update notice:** in the web view, once a new version has downloaded, an info notice reading "A new version is ready." sits above the setup warning, in the same centred slot, with a Reload plain button (named "Reload to update" for screen readers) at the end of its line. It is announced politely and has no dismiss. Full-screen pages leave it out.
- **Setup warning:** while the open Handbook's timetable setup is incomplete, every page shows a warning notice below its title, centred and up to about 688px wide like the form column, reading "Timetable not set up." with a Set up plain button (named "Set up timetable" for screen readers) at the end of its line that opens the timetable upload page. The short wording keeps both on one line at phone width. It has no dismiss. The Manual timetable editor and the timetable upload page leave it out, since they are where setup happens, and full-screen Handbook setup has none.
- **Accessibility:** the scrolling area is a focusable region named "Weekly timetable". Each day is a region named by its full weekday, holding a list of its classes in start order, each with its times in words.

## Navigation

### Bottom navigation (app view)

The navigation of the app layout, below 840px.

- **Page titles:** every standalone page has a visible heading that takes focus on arrival, following the shared [content-width rule](#layouts) in both app layouts.

- **Bar:** a 64px bar plus the safe-area inset, with 24px top corners. It spans the window width, and the destinations share it in equal columns around the centre button.
- **Add button:** a 52px square with 19.5px corners, rotated 45° with an upright icon. Its left and right tips meet the top of the bar. Cancel mode uses an error fill and `--on-error` icon colour.
- **Cutout:** the bar is cut out around the button with an 8px gap and 4px fillets where the cutout meets the bar's top edge.
- **Destinations:** 24px icons with 12px labels, in `--text-secondary`. Hover, press and the current page use `--primary-foreground`. No destination is current while a page for adding or editing a task or event is open. The centre button has no visible label: its accessible name is "Add task or event", or "Cancel" (× icon) while such a page is open.

### Navigation rail (app view)

The navigation of the wide app layout, 840px and wider.

- **Placement:** a column about 80px wide on the left edge, with Add at the top followed by Home, Calendar, Notes and More.
- **Corners:** the top and bottom right corners have a radius of 3/8 of the rail width, including its left safe-area inset (30px at 80px wide).
- **Add:** the same primary action as the bottom bar's centre button, with the same Cancel state.
- **Destinations:** 24px icons with short labels below them and touch targets of at least 48px, styled like the bottom bar's destinations.
- **Sync status:** a non-interactive icon at the bottom, following [Sync status](#sync-status).
- **Not the sidebar:** the rail is built for touch. It has no collapse control, no tooltips and no extra destinations; features without a slot stay in More.

### Sidebar (web view)

- **By layout:** the web layout starts expanded and the user can compress it. Narrow web always shows it compressed, at every width including phones, so Add and every destination stay one tap away. In place of the expand button, a menu button (accessible name "Open menu") opens the full sidebar, with labels, over the page and the scrim; it never pushes the page. The open menu is modal: choosing a destination, tapping the scrim or pressing Escape closes it, and focus returns to the menu button. Widening the window back to the web layout closes the menu and restores the user's last expanded or compressed choice. Every feature has a destination. Rarely used features are later expected to move into Account rather than into an overflow menu.
- **Header:** when expanded, the logo (`public/moddue-logo.svg`, 32px wide) and "Moddue" in `--type-title` and `--text-primary` share a row with the collapse button. When compressed, the logo stays at the top and the expand or menu button sits directly below its row, with no extra gap. The logo is centred on the same 28px line as the destination icons in both states. Leave one button-height gap (40px) between the compressed header's expand or menu button and Add; the expanded header reserves the second button row as well, leaving about two button heights below its collapse button. Add and the navigation stay vertically aligned between states.
- **Add:** comes before the navigation, as a filled primary button with the accessible name "Add task or event". It becomes plus-only when compressed.
- **Padding:** 8px on every side, so every button sits 8px from the sidebar's edges, and the compressed sidebar is 56px wide around its 40px buttons. An extra button-height gap (40px) separates Notes from Handbooks, in expanded and compressed sidebars and the overlay menu.
- **Corners:** the top and bottom right corners are rounded 23px, the 15px button radius plus the 8px padding, so they follow the curve of the collapse button at the top and the account button at the bottom.
- **Rows:** 40px buttons 4px apart. Icons are 20px and stay at fixed horizontal positions; a 10px inset centres them in the 40px compressed button.
- **Row states:** default rows are transparent. Hover uses `--primary-subtle` and the current page `--primary-container`, both with a `--primary-foreground` foreground.
- **Motion:** compressing or expanding animates the sidebar's width over 200ms with the popover curve. Every icon, the logo and the account picture keep their horizontal positions; the collapse button disappears and reappears at its new spot, at the end of the logo row or below the logo, without moving, and the account picture glides to its compressed spot. Labels fade in as the sidebar widens, and stay until it has finished narrowing, fading out meanwhile. In narrow web the menu opens by growing out of the compressed sidebar beneath it, from 56px to the full 240px over 200ms, and closes back into it, with the scrim fading alongside; it does not slide in from the screen edge.
- **Tooltips:** compressed controls show [tooltips](#tooltip) on the right, 12px away.
- **Account button:** at the bottom, in place of a destination. Expanded, it shows a 40px rounded-square picture (15px corners) (the email's first letter in `--primary-foreground` on `--primary-container`, or a `User` icon when not connected), then the email or "Not connected" in `--type-button`, cut off with an ellipsis, over the sync status icon and label in `--type-support` and `--text-secondary`. Compressed, it shows the picture alone in a 40px button, with a 10px `--warning` dot on its corner while changes are not synced, the last sync failed or access has ended, and a tooltip with the email and status. It uses the sidebar buttons' 15px corner radius, expanded and compressed. Hover uses `--primary-subtle`; press and the current page use `--primary-container`. Its accessible name gives the account and the sync status.

### Sync status

- **Placement:** inside the web sidebar's [account button](#sidebar-web-view), at the right of Home's page header in the narrow app view, and at the bottom of the wide app's navigation rail. In both app layouts it is a non-interactive icon.
- **States and Keyline icons:** `CloudOff` for local mode (no Google account connected), `CloudSync` while syncing, `CloudCheck` when synced, and `CloudAlert` when changes are not synced yet, the last sync failed or access has ended (Reconnect). None of these block local use.
- **Labels:** the expanded sidebar's account button shows a 16px icon with a short label; the compressed one marks problems on the picture. The app view shows a 24px icon only, with the label in its accessible name.
- **Announcements:** routine changes, including the short not-synced-yet state after each save, are not announced; the accessible name stays current. A sync that didn't finish and a needed reconnect are announced politely, once, and again only after a sync succeeds or the account disconnects. The status found when the app opens is not announced.

## Open questions

- The second pane for Notes and tasks in the wide layouts: what shows before an item is chosen, what opens beside the list, and what Back does. The form column width is confirmed on devices.
- The 840px boundary between the narrow and wide layouts, to be reviewed on devices.
- Home widget header actions, header dividers, exact spacing and content layouts, following [Home widget grouping](#home-widget-grouping).
- Spinner placement beyond buttons.
- Colours for task types.
- Layouts for the bin, backup/restore and account screens. Their behaviour is in [CONFLICT.md](CONFLICT.md).
