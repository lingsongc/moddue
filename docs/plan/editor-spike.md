# Editor feasibility spike (M03)

22 November 2026. Compares the two agreed candidates, Tiptap 3 (primary) and Milkdown headless core (challenger), against the agreed spike checks. Nothing here is the notes feature: there was no SQLite storage of Yjs data, no Drive transport, no notes UI and no screen-reader testing.

**Decision, 22 November 2026: the user selected Tiptap.** The spike code (`spikes/editor/`) was deleted after the decision, as agreed. The details below that the notes feature will need are kept in "Carry forward to M10".

Versions: `@tiptap/*` 3.35.0 with `@tiptap/markdown` 3.35.0 and `@tiptap/y-tiptap` 3.3.1; `@milkdown/kit` and `@milkdown/plugin-collab` 7.23.0 with `y-prosemirror` 1.3.7 and `remark-math` 6.0.0; `yjs` 13.6.33; `katex` 0.18.11. All MIT-licensed.

## Results

Historical checks ran in headless Chrome 157 using the retired spike's `npm run checks`. Both candidates used the same document, checks and experimental source-mode merger. These commands and source paths no longer exist.

| Check | Tiptap | Milkdown |
|---|---|---|
| 1. Markdown round-trip of headings/marks, lists, checklists, table, code blocks, equations, image, literal text | Pass | **Fail**: hand-written `Costs $5 and $10` becomes an equation |
| S. Untrusted HTML/Markdown does not execute | Pass; raw HTML is dropped | Pass; raw HTML is kept in the document and Markdown output, shown as inert text |
| 2. Offline edits on two devices merge (three devices, reordered and duplicate updates) | Pass | Pass, after a fix (below) |
| 3. Source-mode edit merges with a concurrent visual edit, 5 scenarios | Pass | Pass |
| 4. Revision saved before switching modes restores exactly | Pass | Pass |
| 5. Images stored as `attachment:<id>` references; no inline bytes from paste, HTML or Markdown | Pass, with a shared data-URL filter | Pass, with the same filter |
| 6a. Named toolbar/editor; every insertion button works | Pass | Pass |
| 6b. Keyboard: Tab into toolbar, arrows reach all 10 buttons, Tab to editor, typing, Ctrl+B | Pass | Pass |
| 6c. Simulated IME composition (paragraph, checklist, table cell) commits once | Pass | Pass |
| 7. Lazy editor bundle (JS, gzip, includes Yjs and ProseMirror) | 272.7 kB | 252.1 kB |
| Gboard on Android (user, emulator Chrome 157) | G1–G9 and G11 passed; G10 and G12 not tested | G1–G9 and G11 passed; G10 and G12 not tested |
| Samsung Keyboard | Deferred: needs a physical Samsung phone | Deferred |

The page shell (React, React Aria, toolbar) is 87.2 kB gzip for both. KaTeX CSS is in the shell for this spike; its fonts load only when an equation renders. Both pages loaded and rendered correctly in Chrome 157 on the Medium_Phone emulator at phone width.

## Findings

**Glue code needed.** Tiptap needed 115 lines of non-comment code; Milkdown needed 201 lines. Shared code adds 165 lines for source-mode merging and 29 for the data-URL filter.
- Tiptap: an image node view that resolves attachment references, the data-URL filter (its `allowBase64: false` covers HTML paste but not Markdown import), and a stricter inline-maths rule so `$5 and $10` stays text (Pandoc's rule: no space after the opening `$` or before the closing `$`, no digit after the closing `$`).
- Milkdown: maths node schemas and KaTeX views (the core has no maths), a checkbox view for task items (GFM task items have no checkbox otherwise), the image view, the data-URL filter, and a table fix. Fixing the `$5 and $10` misparse would need a change below remark-math at the micromark level; `remark-math` only offers turning single-dollar maths off entirely.

**A Milkdown sync bug.** Table cells without alignment parse as `alignment: null`, but the schema default is `"left"`. Yjs does not store null attributes, so another device loads the cell as `"left"` and writes `:---` alignment markers. The two devices then never have identical documents. Changing the attribute default to `null` fixed it. A similar mismatch could exist for other attributes and would only show up across devices.

**Markdown normalisation** (content is kept, the text changes):
- Both pad table columns to equal widths.
- Tiptap writes `<` and `>` as `&lt;` and `&gt;`, so `2 < 3` reads `2 &lt; 3` in source mode. It also adds a trailing empty paragraph.
- Milkdown writes `*` bullets instead of `-`.
- Tiptap's Markdown tables allow one paragraph per cell, which matches the "no advanced table formatting" rule.

**Source-mode merging.** All five scenarios pass for both editors: different paragraphs; the same paragraph with the remote edit arriving later; the same paragraph with the remote edit already received (kept as a recovery copy with a warning); an inserted block and ticked checklist against a remote delete and append; and two local changes in one paragraph with a late remote insertion between them. Two design points were needed:
- Each change is a separate transaction. With several changes in one transaction, a late remote insertion between them moved to the wrong place. The likely cause is that the Yjs binding syncs a transaction as one changed range.
- Plain-text paragraphs are compared word by word. Paragraphs with marks or nested blocks fall back to one smallest changed range, which could still move a late remote insertion inside that range.

This merge logic is a spike experiment, not a proven integration. It needs review and broader testing before it ships. If the note's block count changes during the Markdown round-trip, it falls back to keeping the whole source edit as a recovery copy.

**Revisions.** Restoring a revision replaces later edits. Under the project rules, a real restore must be deliberate and save the current version first.

**Not tested:** screen readers, phone layout beyond a visual check, real IME composition languages, large notes, Yjs history/garbage-collection growth, storage of Yjs updates in SQLite, and Drive transport.

## Recommendation (accepted)

Choose **Tiptap**. It passes every automated check and needs less glue. Its maths, checklists and image handling work through open-source extensions. It drops raw HTML instead of storing it in notes. The `$` amount fix is a small tokenizer override. Milkdown is about 20 kB gzip smaller and its source output is cleaner for `<` and `>`. Against that, it needed its own maths and checkbox code, it had a cross-device attribute bug, and it misreads hand-written dollar amounts without a parser-level fix. The Gboard pass found no difference between the two.

## Carry forward to M10

- **Extensions used:** `StarterKit` with `underline: false` (no Markdown form) and `undoRedo: false` when Yjs is bound (use Yjs undo instead); `Markdown`; `TableKit` with `resizable: false`; `TaskList`, `TaskItem` with `nested: true`; `Image` with `allowBase64: false` and a node view that resolves `attachment:<id>` to an object URL; `BlockMath` with KaTeX `displayMode: true`; `FileHandler` for pasted/dropped images; `Collaboration` bound to a `Y.Doc`. The Yjs binding renders its first state on a timer, so edits made immediately after creating the editor can be overwritten.
- **Inline maths rule.** Replace `InlineMath`'s Markdown tokenizer with the Pandoc rule: `/^\$(?![\s$])((?:\\\$|[^$])*?[^\s\\])\$(?![\d$])/`, with the captured group as the LaTeX. The stock rule `/^\$([^$]+)\$(?!\$)/` turns `Costs $5 and $10` into the equation `5 and`.
- **Escape `$` only when needed (user decision).** Not built yet. The stock serializer writes literal `$` unescaped, so text typed in the visual editor like `pay $x$ now` would come back as an equation after a round-trip. When writing Markdown, check each plain-text run against the inline maths rule above and write `\$` only for dollar signs that would otherwise start or end maths; leave every other `$` as typed. The parser treats `\$` as a plain dollar sign. Users never need to type `\$` for prices in Markdown mode; they need it only for literal text that looks like maths. Required round-trip tests:
  - `$x$` typed as plain text in the visual editor stays plain `$x$` after switching to Markdown (where it shows as `\$x\$`) and back.
  - `$10`, `$5 and $10` and `$5,$10` survive both directions with no backslash added.
  - `\$x\$` typed in Markdown shows as plain `$x$` in the visual editor.
  - `$E = mc^2$` typed in Markdown becomes an equation, and an equation node is written back as `$E = mc^2$`.

  Escaping every `$` was considered and rejected because it would add backslashes to prices the user typed without them. The literal `\$` form matches what Obsidian users do and what Milkdown's serializer did in the spike. GitHub instead documents `<span>$</span>` outside maths and `\$` inside it ([GitHub docs](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/writing-mathematical-expressions)); Moddue drops raw HTML, so it cannot use the span form. Optionally also accept GitHub's `` $`…`$ `` inline form on import.
- **Data-URL filter.** `allowBase64: false` covers only HTML paste. A small ProseMirror plugin also removed `data:` images from pasted slices (`transformPasted`) and from any transaction (`appendTransaction`), which covers Markdown import.
- **Source-mode merge method (not selected).** Parse the Markdown open at entry and the edited Markdown, diff top-level blocks against each other and against the live document, and write only changed blocks. Apply each change as its own transaction, and use word-level replacements for plain-text paragraphs. If a block also changed remotely, keep the local version as a recovery copy and warn. If the block count changes in the round-trip, fall back to keeping the whole edit as a recovery copy. It passed five scenarios; it needs review and wider tests before shipping.
- **Open checks:** G10 (typing line stays above the keyboard), G12 (real composition languages), Samsung Keyboard, screen readers, the app's WebView rather than Chrome, large notes, and Yjs history growth.

## Android input checks to repeat during integration

The retired spike ran in emulator Chrome 157, not the app WebView. G1–G9 and G11 passed for both editors: autocorrect/suggestions/glide typing, deleting through bold text, checklist creation/toggling, table-cell editing, literal dollar amounts, selection formatting and a Markdown edit.

G10 (typing line stays above the keyboard) and G12 (real composition-language entry in paragraphs/table cells) were not tested. Repeat these and the passed cases in the integrated WebView editor. Samsung Keyboard remains deferred until suitable hardware is available. The deleted spike's server/ADB setup instructions are intentionally omitted.
