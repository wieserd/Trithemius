# Live Entities, Reusable Blocks & Footnotes

[Back to README](../README.md)

Trithemius models recurring story elements, reusable prose snippets, and scholarly notes as structured objects instead of plain static text.

---

## Live Characters & Entities (`@`)

- **Entity Kinds:** Track characters, places, concepts, objects, or domain terms in a dedicated panel and multi-window studio (`/project/:id/entities`).
- **Live Rename Propagation:** Insert `@` entity chips anywhere in your manuscript. Updating an entity's primary name, variant, alias, or attribute automatically propagates across the editor and all compiled outputs (PDF, EPUB, LaTeX, HTML).
- **Rich Entity Data:**
  - **Variants & Aliases:** Insert different name forms (full name, nickname, title, shortened alias) per occurrence.
  - **EN / DE Pronoun Assist:** Context-aware pronoun suggestions (`Tab` / `1` / `2`) bound to an entity's grammatical gender/pronoun set.
  - **Attributes, Relationships & Milestones:** Record structured traits, view the **Relationship Graph**, and inspect chapter coverage in the **Presence Matrix**.
  - **Portraits (`entityImage`):** Drag or insert inline entity portraits with size presets (`small`, `medium`, `full`) and optional captions.
  - **Unlinked Mention Scanner:** Scan plain text for unlinked occurrences of entity names and link them in one click.

---

## Reusable Content Blocks (`/`)

- **Create & Insert:** Insert shared disclaimers, recurring descriptions, epigraphs, or boilerplate via `/` → **Content Block**, `/block.name` (creates a new block if no match exists), toolbar, or drag-and-drop from the Blocks panel.
- **Adaptive Selection-to-Block Pill:** Highlight prose to reveal a floating conversion pill:
  - Single unit → converts to **Block “≤3-word summary”**.
  - Multiple paragraphs → choose **N Blocks** (creates one uniquely named block per paragraph/unit using an EN/DE ≤3-word summarizer, pairing headings with their following paragraph) or **1 Block**.
- **Three Display Modes:** Switch between **Link** (compact pill bar), **Full** (card with quiet inline editing and click-outside auto-save), and **Flow** (seamless inline prose).
- **Drag-and-Drop in Manuscript:** Drag any embedded block card, link bar, or flow header via its grip handle to reorder it within a section or move it directly into another section.
- **Nested Block Guardrails:** Content blocks can embed other blocks with three built-in protections:
  1. **Cycle Prevention:** Self-references and cyclic dependencies are blocked both in the picker UI and on the server API (`400`).
  2. **Transitive Usage Tracking:** Usage statistics and removal warnings show both direct manuscript locations and indirect *"via Parent Block"* placements.
  3. **Dependency Bundling:** Exporting a single block or folder to `.json` automatically bundles any referenced child blocks inside the package.

---

## Spot Footnotes

- **Marked-Passage Anchoring:** Select text and click **Footnote** in the selection pill, toolbar, or `/footnote` to attach a spot footnote anchored to the exact passage (rendered with a numbered superscript and subtle dotted underline).
- **Full Marked Text as Title:** Uses the full marked passage as the footnote title/anchor context for clear scanning in the Footnotes panel and `/project/:id/footnotes` index.
- **Inline Popover Editing:** Click any superscript or anchor to edit footnote prose in a floating popover with automatic click-outside save.
- **Continuous or Per-Chapter Numbering:** Switch between book-wide (`1, 2, 3…`) and per-chapter (`1, 2…`) numbering in Project Layout settings.
- **Non-Destructive Delete:** Deleting a footnote removes only the footnote marker and anchor mark — your manuscript prose is never deleted.
- **Full Export Parity:** Compiles cleanly to XeLaTeX `\footnote{...}` (`\counterwithout` / `\counterwithin{footnote}{chapter}`), EPUB 3 (`epub:type="noteref"` / `epub:type="footnote"`), and HTML/WebKit print.
