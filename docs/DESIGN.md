# Moddue design

The design decisions behind Moddue, so that new screens and components look and behave like the rest. Read it before any interface change.

It holds rules that apply across features, and the reasons for them. It doesn't hold how one component or page looks or how anything is built: exact values are in the [theme](../src/shared/theme.css) and [type](../src/shared/fonts.css) tokens, and the Components page at `/components` shows the shared components. What a feature does is in [PRODUCT](PRODUCT.md).

## Principles

- **Restrained and rounded.** Clear hierarchy, with the user's work standing out from the interface around it.
- **Space before boxes.** Group by alignment and whitespace first, then a divider, and only then a card. A card is a distinct item, not the default wrapper for a section. Avoid cards inside cards.
- **Reuse before inventing.** Use the shared component, colour role, type role or spacing step that exists. A new feature should feel like part of Moddue without copying another feature's layout.
- **Two views, shared parts.** The web view and the app view are built from the same components. A narrow web window is still web, and a wide app window is still touch-first.
- **Let content grow.** Containers wrap and grow for long text and large type instead of clipping it.
- **Exceptions are local.** A component may break a rule here when its content needs it. Keep the exception with that component, not in this document.

## Shape

- **Corners follow height.** The corner radius of a control or a square picture is 3/8 of its height. Prefer rounded squares to circles; small marks and artwork may keep their own shape.
- **Nested corners are concentric.** An inner radius is the outer radius minus the distance between the two edges, so the curves run parallel. A card or dialog takes its corners from the controls and insets inside it, not from its own height.
- **Lines are 2px**: borders, dividers, icon strokes and focus rings. Don't use thinner lines as a quieter alternative; leave the line out instead.
- **Not every surface needs an outline.** Fill, grouping or elevation can be enough.
- **Floating surfaces** (dialogs, sheets, menus, popovers, tooltips, toasts and toolbars) are separated by the raised surface colour and a soft shadow, not a visible outline. They must still show an edge in forced-colours mode. Only modal surfaces dim the page behind them.
- **Feedback fits the control.** Hover, press and focus all follow the shape of the area that can be pressed.

## Spacing

Use a 4px rhythm, with 2px for fine separation. The closer two things are related, the closer they sit.

| Step | Use |
|---|---|
| 2px | Fine separation in dense content |
| 4px | Tightly related items and stacked information |
| 8px | Related controls, an icon and its text, compact insets |
| 12px | Separation within a group |
| 16px | Ordinary content padding, form items and tile gaps |
| 24–28px | Between groups or sections |
| 32–40px | Between major parts of a page, and wide page gutters |

- Content surfaces use 16px of padding by default. 8px is for compact ones, such as menus and dense cards.
- Other values are allowed to keep corners concentric, meet a touch target or balance something by eye.

## Colour

Components use colour roles, never fixed values. Every role has a light and a dark value.

| Colour | Meaning |
|---|---|
| Indigo (primary) | The main action, selection and focus |
| Teal (secondary) | A second accent beside primary |
| Amber | Pending, or needs attention |
| Blue | Ongoing, or information |
| Green | Done, or success |
| Red | Overdue or failed, and destructive or cancelling actions |
| Module colours | Which module something belongs to |

- Text on any fill meets 4.5:1 contrast, and the outline of a control meets 3:1. A coloured fill must be visible against the page. Disabled text is exempt, so never use it for something the user needs to read.
- Colour is never the only sign of a status, a selection or a module. Pair it with a label, an icon or an accessible name.
- Hover, selection, press and keyboard focus are different states and must look different. Selection stays clear without a pointer.
- Dark mode uses muted, soft colours, never neon.
- Module colours are kept apart from the app's own indigo, so a module never looks like an action.
- PDF pages stay white in both themes, so annotation colours don't change with the theme. Colours laid over text keep black text readable, and colours for lines and text read clearly on white.

## Typography

Urbanist is for headings and the app name, and Google Sans for everything else.

- Use the shared type roles: page title, section title, small heading, body, compact body, button, label, supporting text, badge and navigation. Don't add a size for one page.
- Tell things apart by weight and colour before size. In a list, the main text is medium weight and the supporting text is regular.
- Numbers that line up or change in place use tabular figures. Emphasis never changes a control's width.
- Labels and names use title case, with short words lowercase unless first. Page titles, flow steps, buttons, navigation, tabs, help and error text use sentence case.
- Write text in the case it is shown in. Don't change its case with styling, because its accessible name would then differ.
- Truncate only where space is short, and keep the full text available in the details and to assistive technology.

## Icons and illustration

- Use Keyline icons, outlined by default. The filled version can mark the selected destination.
- One icon means one thing everywhere. Leave out icons that only decorate.
- An icon that stands alone has an accessible name.
- Illustrations share one style: the same perspective, proportions, lighting and level of detail, in restrained colour. They support the academic tools and stay lightweight.

## Motion

- Motion explains a change of state or place. Nothing moves for decoration inside the tools.
- Feedback on a control takes about 120–180ms, and larger changes about 200ms. Things start fast and settle softly.
- A surface that opens grows from what opened it and closes the same way.
- With reduced motion, the result appears at once.

## Layouts

Each view has a narrow and a wide layout, chosen by the width of the window at one shared boundary of **840px**. Tablets, foldables and rotated phones follow the width they have. Inside a page, a component adapts to the space it is given, not to the window.

| | Wide web | Narrow web | Narrow app | Wide app |
|---|---|---|---|---|
| **Primary input** | Mouse and keyboard | Mouse and keyboard, usable by touch | Touch | Touch |
| **Navigation** | Sidebar, expanded or compressed by the user | Compressed sidebar; a menu opens the full one over the page | Bottom navigation | Navigation rail |
| **Short forms** | Dialog | Dialog | Page or bottom sheet | Second pane where available, otherwise page or bottom sheet |
| **Confirmations** | Dialog | Dialog | Dialog | Dialog |
| **Sync status** | Sidebar account control | Sidebar account control | Home page header | Navigation rail |
| **Progress through steps** | Vertical, with labels | Horizontal markers | Horizontal markers | Vertical, with labels |
| **Second pane** | Where appropriate | None | None | Where appropriate |

- **Width.** Lists, schedules and dashboards use the space available. Forms and long reading text stay in a centred, readable column. A page's title spans the page, and a form's actions line up with the form.
- **App forms keep the navigation in reach.** Persistent navigation, safe areas and the on-screen keyboard never cover content.
- **Things stay where they are.** Selecting something never moves the rows or buttons under the pointer.
- **Scrolling.** Let content wrap or grow first. Sideways scrolling is only for continuous content, such as a schedule or a row of tools, and its edges fade where there is more.
- **Toolbars.** Tools for a document float at the bottom, centred on it. When they don't fit in one row, the most used stay in view and the rest open from More.
- **Full-window work**, such as setup or a PDF, covers the navigation and has its own way out.
- **Browsing pages** put search first, then filters, then the content. Search results are always a list.

## Interaction and accessibility

- Touch targets are at least **48×48px** and don't overlap. Enlarge the area that can be pressed, not every visible control. The app view is always touch-first; the web view enlarges targets when touch is the main input.
- Keyboard use is what the standard components and the browser give. Focus is always visible, and returns to where it was when a temporary surface closes. No feature needs its own keyboard route.
- Anything that can be dragged or swiped can also be done with an ordinary control.
- Selected items are filled, items being cut or dragged fade, and a place that accepts a drop is outlined.
- In a list where several choices can be ticked, show the empty checkboxes too. A list that takes one choice shows none.
- Respect browser text size and zoom. Layouts adapt before they hide anything.
- A failed action keeps what the user entered and says how to recover. A control that is busy shows it and can't be pressed twice.

## Open questions

- The second pane for tasks, and for a list beside an open note, in the wide layouts: what shows before an item is chosen, what opens beside the list, and what Back does.
- The 840px boundary between the narrow and wide layouts, to be reviewed on devices.
- Layouts for the bin, backup/restore and account screens. Their behaviour is in [CONFLICT](CONFLICT.md).

## Changing this document

Add a rule only once it is agreed and only if it would guide something not built yet. Leave out how one component, page or feature looks, and any value that can be read from the tokens.
