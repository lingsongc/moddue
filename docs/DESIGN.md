# Moddue design

Updated: 25 November 2026. This is the maintained visual/component reference. The shared-component batch is accepted; wider product layouts and values explicitly labelled provisional remain open. The current app is the minimal task-title/Save page. Component previews and their draft plan were removed; do not restore a catalogue. Personal previews, when requested, contain only the requested controls and sliders.

## Foundations

Use React Aria Components under Moddue components, colocated CSS Modules and CSS custom properties. Global tokens live in `src/theme.css`; bundled font imports are in `src/main.tsx`, with font roles in `src/fonts.css`. Root tokens also reach body-portalled overlays. No runtime font CDN is required; retain bundled font licences.

| Role | Light | Dark |
|---|---|---|
| Background | `#F8FAFC` | `#0E141F` |
| Main text | `#0E141F` | `#F8FAFC` |
| Surface/editor | `#FFFFFF` | `#182233` |
| Primary fill | `#4F46E5` | `#4F46E5` |
| Filled-primary text | `#FFFFFF` | `#FFFFFF` |
| Accent/link | `#4F46E5` | `#A5B4FC` |
| Tonal selection/hover | `#EEF2FF` | `#25234B` |
| Success/progress | `#0F766E` | `#6CCFC4` |
| Success background | `#D1FAE5` | `#153D3A` |
| Secondary text | `#475569` | `#94A3B8` |
| Border/divider | `#E2E8F0` | `#334155` |

Warning/error/info palettes and wider type/spacing scales remain provisional. Follow actual semantic tokens for state colours; light-mode hex values below are examples, not dark-mode overrides.

- Urbanist Bold 700: brand wordmark and headings. Google Sans: body/UI; tabular numerals for aligned numbers. The full Google Sans variable face includes grade 100 for field labels.
- Standard rounded corners; every button radius is height × 3/8, including square icon-only buttons. No circular buttons. Field radius independently follows single-line field height × 3/8.
- Visible borders and focus indicators are 2px. Use visible keyboard focus, accessible names and useful announcements. Respect reduced motion.
- Reserve non-overlapping targets of at least 48×48 even when a visible control is 40px. Larger mobile visual defaults remain unconfirmed.
- No nested cards. Group content with spacing, headings and dividers. Kanban columns and Home widgets are unboxed.

## Buttons and icons

`src/components/Button` wraps React Aria with primary, secondary/tonal, text, icon and outline variants.

| Property | Default |
|---|---|
| Visible height / icon-only side | 40px |
| Radius | 15px (height × 3/8) |
| Label | Google Sans 600, 14px, 21px line height; single line |
| Horizontal padding | 20px; icon-only 0 |
| Vertical padding at default height | 7.5px plus 2px border per side |
| Icon / stroke / label gap | 16px / 2px / 8px |
| Outline | 2px button colour; other variants reserve a transparent border |
| Tonal fill | 10% button colour, 90% surface |
| Hover / pressed overlay | 8% / 14% foreground |
| Focus | 2px focus-token ring, 3px offset |
| Disabled | 38% opacity, activation disabled |
| Shadow / button motion | None |

Left/right icons are optional. Matching icon slots centre the label against the whole button; the empty slot yields first under width constraint, then the label truncates. Keep the complete accessible name and hide decorative icons. Icon-only buttons require `aria-label` or `aria-labelledby`. Custom fills may need an explicit contrasting `onColor`.

Pending buttons keep their label/space and replace or reserve the icon slot with a spinner. Consumers reserve at least 48×48 hit regions; the base Button alone does not enlarge every target.

Use the shared `Icon` wrapper for Tabler icons: default 16px, stroke 2; explicit overrides are supported. Field/calendar navigation icons are 20px. Third-party icons passed directly keep their own defaults.

## Fields

`src/components/Fields` contains TextField (single/multiline), Selector, DatePicker and TimePicker. They use React Aria semantics and shared styles.

| Property | Default / rule |
|---|---|
| Single-line height / content size | 52px / 16px Google Sans |
| Radius | 19.5px; follows single-line height × 3/8 |
| Content inset | 16px inside the 2px border (18px from outer edge) |
| Label | Title Case, 12px/16px, grade 100; aligned with content |
| Default / hover border | `--control-border` / `--secondary` |
| Focus / invalid | `--focus` / `--error`; invalid takes precedence |
| Icons | Tabler 20×20, stroke 2 |
| Picker/clear button | Square max(48px, field height − 4px), no padding |
| Supporting text | 12px/18px; collapse completely when empty |

Fields default to required. Set `isRequired={false}` for “(Optional)” and corresponding semantics. Supply description and/or validation errors through React Aria slots; errors replace help visually and long messages wrap. Nested picker buttons use the field focus border; standalone popup controls retain their own indicators. Label alignment uses 14px margin plus 4px padding.

Multiline TextField defaults to three rows, resizable vertically to eight with scrolling (bounds configurable). Its radius stays tied to single-line height. The pointer-transparent resize arc sits 4px from bottom/right, radius = field radius − 4px, and follows outline state colours. Native resizing remains enabled; hiding the stock grip uses `::-webkit-resizer`, so other engines need checking.

### Popovers and selection

All field popovers use 8px padding, a 2px border, the originating field radius/font size and inner radius max(0, outer radius − padding). `useFieldPopoverStyle` measures radius/font size when opening and forwards them through the portal; it does not continuously track changes while open. Selector width matches its field. Date/time popups use content width bounded by the viewport and align to the field's right edge.

Options have at least 48px row targets and 4px gaps. Selected items use primary/white; hover uses tonal colour. Chevrons rotate while open. React Aria supplies dismissal and focus return; Enter confirms picker selections. Motion must respect reduced-motion preferences.

### Date picker

Editable date segments, optional clear action and a 360px calendar with seven 48px day targets and six 4px gaps. The popup may scroll internally on narrow screens to preserve targets without page overflow. Today has a 2px inset marker. One aria-hidden keyboard-focus frame follows the focused date over 140ms with `cubic-bezier(.16, 1, .3, 1)`. React Aria owns date navigation, selection and announcements.

### Time picker

Controlled 24-hour, minute-precision segments and two looping wheels: 88px each, a 12px colon column, 8px gaps, five visible 48px rows and a tonal selected band. Hour/Minute headings are centred, at least 30px high, grade 100, following field font size.

Wheel events step one digit; touch scrolling commits the centred value immediately and later recentres repeated rows without changing the time. Pointer selection, arrows, Page Up/Down, Home/End and Enter confirmation are supported. Hours and minutes wrap independently. Discrete movement animates for 160ms; focus remains visible. Actual Android touch/inertia and keyboard acceptance remain open.

Fields use React Aria date types and `@internationalized/date` 3.12.4. They do not implement persistence or deadline timezone conversion. Task owners apply the domain rule: selected date with omitted time resolves to 23:59 in the entry timezone. Current App.tsx has no date/time controls.

## Other shared components

These are the current implementation/review values; dimensions and semantic palettes not explicitly confirmed remain provisional.

| Component | Current treatment and ownership |
|---|---|
| Checkbox / RadioGroup | 24px rounded-square indicators, 9px radius in 48px targets. Radio mark: 10px, 3.75px radius. RadioGroup defaults required/vertical; horizontal options wrap. Preserve native control semantics. |
| Switch | 48×28 rail, 4px inset, 20px thumb/7.5px radius, rail radius 11.5px; no rail border/shadow. Off rail uses secondary, off thumb surface; selected rail primary/thumb white. Separate focus ring and 48px target. |
| Dialog / ConfirmationDialog | Centred, 400px/720px max width, 24px padding/radius, bounded scrolling, labelled title and Close. Modal boundary matches visible surface for backdrop dismissal. Owner handles dirty-state dismissal; confirmation invokes its action then closes. Footer wrappers/help are supported; only action buttons get expanded hit areas. |
| ActionMenu | Compact centred Tabler dots; 8px popup padding, 16px outer/8px inner radius, 48px rows. Owner supplies action labels and destructive/disabled state. |
| Tabs | Segmented only; selected primary/white. Visible tabs 40px high/15px radius with reserved ≥48px targets. Missing/disabled selection falls back to first enabled; controlled owner reconciles its state. |
| StatusBadge | Filled semantic background; 32px nominal height/12px radius; 16px icon, 12px text/16px line height, 2px transparent border, padding 6px top/bottom/left and 10px right. Icon is 8px from outer top/left/bottom. Noninteractive. |
| InlineNotice | Plain icon/body/optional action; no outer card/side marker. Owner chooses off/polite/assertive announcements. Visible text carries meaning. |
| Spinner | 16px ring, 2px stroke, current foreground, one-second rotation; static under reduced motion. Supply a label when standalone. Placement is chosen by its owner. |
| ProgressBar | 8px track/4px radius; owner supplies measured values. Missing/invalid ranges are indeterminate. Reduced motion disables animation. |

## Product compositions still to build

Use **Home** as the landing label/title. HomeWidget belongs to `src/features/home/components`: an unboxed semantic section with tool title, navigation action and content, separated by spacing. Exact action appearance, spacing and feature content remain open. TaskCard belongs to Tasks even when reused elsewhere. Product compositions are not shared-component catalogue work.

Tasks: Kanban with Not started, optional In progress (on by default), Completed; unboxed columns. Disabling In progress requires confirmation before moving its tasks to Not started. Mobile full board uses tap/keyboard status tabs; task-card swipes move one active status right/left, skip disabled status and stop at ends. Fast/sufficient travel commits, short slow movement snaps back. Thresholds, scroll/tap discrimination and non-gesture actions need implementation checks. Home task-summary layout remains open.

Calendar: deadline day opens a large detail dialog with previous/next day, deadlines and Add task. Task details replace its body with Back. Add task opens its dedicated page with the date prefilled. Phone presentation remains undecided between drawer and large centred dialog.

## Existing evidence and remaining acceptance

Historical component checks (20–21 November) covered desktop and 390/320px layouts, both themes/portals, keyboard selection, dialog focus/backdrop boundaries, pending widths, progress states, textarea resizing and field/button geometry. Review fixtures were removed. Those results are not current product or Android acceptance.

Still required: representative screen design, full text scaling, real Android touch/IME/keyboard lifecycle, screen readers, broader browser engines and final semantic palettes. Storage/editor evidence lives separately in [testing](plan/sqlite.md) and [editor spike](plan/editor-spike.md); do not infer those features from component demos.
