# Writing Studio

[Back to README](../README.md)

Trithemius provides a distraction-free, multi-view manuscript studio backed by live rich-text editing and automatic local saving.

---

## Three Drafting Views

- **All (Continuous Scroll):** Edit the entire book seamlessly with dashed section dividers, scroll-spy binder tracking, and drop zones directly between sections.
- **Focus:** Isolate the currently selected scene or chapter on a clean centered sheet.
- **Print (Paperback Mode):** Draft directly inside live trim proportions, margins, typography, running headers, and chapter openers from your active publishing template.

---

## Navigation & Dockable Workspace

- **Left & Right Dockable Rails:** Drag-and-drop **Structure**, **Inspector**, **Blocks**, **Entities**, and **Footnotes** panels between the left and right sidebars or hide any panel.
- **Miller Columns & Binder Tree:** Browse nested parts, chapters, and scenes, reorder or nest via drag-and-drop, and quickly toggle compile inclusion or section roles.
- **Quick Jump (`⌘K`):** Instantly jump to any document, character/entity, or reusable block across your project.

---

## Editor Comfort & Themes

- **Color Themes:** Cycle between **Light** (warm paper), **Sepia** (reading cream), and **Dark** (night drafting) directly from the Write toolbar or App Settings. Print mode sheets remain warm-white so page proofs stay accurate.
- **Typewriter Scroll:** Keep the active typing line vertically centered (~45% viewport height) while drafting long passages.
- **Smart Typography:** Toggleable language-aware curly quotes, dashes, and ellipses (`...` → `…`), with per-project presets:
  - `auto` — Follows UI or book language
  - `en` — English (`“…”` / `‘…’`, `--` → `—`)
  - `de` — German (`„…“` / `‚…‘`, `--` → `–`, `---` → `—`)
  - `guillemets-fr` — French guillemets (`«…»`)
  - `guillemets-de` — German guillemets (`»…«`)
- **Formatting Toolbar:** Undo/Redo, Headings (`H1`–`H3`), Bold, Italic, Underline, Strikethrough, Hyperlink Popover (`⌘⇧K`), Blockquote, Bullet & Ordered Lists, Code Block, Horizontal Divider, plus `@` Entity, Block, and Footnote insertion.

---

## Find & Replace (`⌘F` / `⌘⇧F`)

- **This Section (`⌘F`):** Live in-editor match highlights, Previous/Next stepping, single Replace, and single-undo Replace All.
- **Manuscript (`⌘⇧F`):** Search across the whole manuscript with grouped snippet previews; click any result to jump straight to that occurrence.
- **Matching Options:** Case-sensitive (`Aa`), Whole Word (`W`, Unicode/German umlaut aware), and Regular Expressions (`.*`) with `$1` capture support.
- **Safe by Default:** Only matches prose text — entity chips, footnote anchors/markers, and formatting marks are preserved intact, and Reusable Blocks are excluded unless **Include Reusable Blocks** is explicitly enabled.

---

## Split & Merge Sections

- **Split Section at Cursor:** Trigger via `/split`, the **Split** header control, or the binder context menu to split at the cursor position, create `<Title> (Part 2)` immediately after, and auto-focus its title for renaming.
- **Merge with Next Section:** Append the following section's prose, synopsis, and notes into the current section while moving the merged section safely to Trash (reversible).

---

## Writing Goals & Session Progress

The bottom status bar displays:
- **Section Words & Target**
- **Today's Session Progress** (`+N` words written today vs. daily target)
- **Book Total & Progress** (with completion percentage)
- **Estimated Print Pages & Reading Time**
- Click any metric or **Goals** to adjust your daily session target, book word target, active section target, or words per print page.

---

## Dockable Section Inspector

Dock **Inspector** in either sidebar rail (right by default) for three section-aware tools:
- **Notes:** Set each section's **Draft Status** (`Outline`, `Draft`, `Revised`, `Final`, shown as colored status dots in the Structure tree), adjust its **Section Word Target**, and keep private **Synopsis** and **Notes**.
- **Comments:** Review all open or resolved editorial notes for the current section or across the whole manuscript, filter by status, and click any item to jump directly to its highlighted passage.
- **Snapshots:** Capture manual milestones, compare any snapshot against the current draft with line diffs, or restore previous versions safely.

---

## Inline Editorial Comments & TODOs

- **Attach Comments:** Select prose and use the **Toolbar**, the **Selection Pill**, or `/comment` to attach a color-coded comment (`amber`, `blue`, `rose`, or `green`).
- **Resolve & Non-Destructive Delete:** Resolve/reopen notes, filter in the Inspector, or delete a comment to remove only the highlight marker while keeping your prose untouched.
- **Strictly Non-Printing:** Editorial comments and highlight marks are stripped completely from XeLaTeX PDF, WebKit Print PDF, and EPUB 3 exports.

---

## Snapshots & Version History

- **Manual & Daily Auto-Snapshots:** Take named manual snapshots anytime, while Trithemius automatically saves a daily snapshot on your first edit of the day (`Daily — YYYY-MM-DD`).
- **Automatic Safety Backups:** Safety snapshots are created automatically before **Restore** (`Before restore`), **Split** (`Before split`), **Merge** (`Before merge`), and **Replace All** (`Before Replace All`). Automatic snapshots auto-prune beyond 20 per section; manual snapshots are kept indefinitely.
- **Compare & Undoable Restore:** Inspect side-by-side or inline diffs in the Snapshots modal before restoring any version, synopsis, notes, status, or word target.

---

## Speech-to-Text Dictation (German & English)

- **Enabled by Default:** Click **Dictate** in the editor toolbar, press `⌘⇧D`, or run `/dictate` to dictate prose directly into your manuscript (can be toggled off anytime in **App Settings**).
- **Live In-Manuscript Typing & 3s Auto-Finalize:** Spoken words stream directly at your cursor in real time and automatically lock in after a 3-second speaking pause while keeping recording continuously active until you press `Esc` or **Stop**.
- **Native macOS Recognition:** Uses Apple `SFSpeechRecognizer` + `AVAudioEngine` with automatic punctuation and on-device offline recognition when supported by your Mac.
- **Languages:** Supports **Deutsch (`de-DE`)**, **English US (`en-US`)**, and **English UK (`en-GB`)** — auto-selected from your UI/book language or switched live right from the toolbar.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘K` / `Ctrl+K` | Open Quick Jump modal |
| `⌘F` / `Ctrl+F` | Find & Replace in current section |
| `⌘⇧F` / `Ctrl+Shift+F` | Find & Replace across whole manuscript |
| `⌘⇧K` / `Ctrl+Shift+K` | Insert or edit hyperlink |
| `⌘⇧D` / `Ctrl+Shift+D` | Toggle Speech-to-Text Dictation (`Esc` to stop) |
| `⌘\` / `Ctrl+\` | Toggle Structure sidebar panel |
| `⌘S` / `Ctrl+S` | Flush pending saves immediately |
| `@` | Open Character / Entity picker |
| `/` | Open Slash Commands (`/block`, `/block.name`, `/footnote`, `/comment`, `/dictate`, `/split`, …) |
