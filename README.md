<div align="center">
  <img src="macos/AppIcon.png" alt="Trithemius" width="160" />
  <h1>Trithemius</h1>
  <p><em>A calm, local-first writing studio for books, essays, and structured manuscripts.</em></p>
</div>

---

## Features

- **All, Focus & Paperback Print Views:** Scroll seamlessly through your manuscript in **All** view with dashed section dividers, draft in distraction-free **Focus** mode, or switch to **Print** view styled directly from your publishing template.
- **Live `.pdf` Spread Preview:** Open a split-pane `.pdf` proof right beside your editor or template designer with 2-page verso/recto spreads, chapter or full-book scope, and mirrored margin & bleed guide overlays.
- **Structure Sidebar, Miller Columns & Section Roles:** Track your scroll position automatically, jump anywhere with `⌘K`, reorder/nest via drag-and-drop, and assign per-item roles (**Part**, **Chapter**, **Sub-chapter**, **Text-only Part** without headline, or **Front/Back Matter**) with configurable scene separators.
- **Live Entities & Reusable Blocks:** Insert `@` entity references (characters, places, terms) that update everywhere on rename, and embed `/` reusable content blocks anywhere in your manuscript.
- **Print `.pdf`, `.epub` & `.tex` Publishing:** Configure trim sizes (6×9", 5×8", A5, A4, US Letter), mirrored gutter margins, bleed, typography, TOC depth, and running headers via portable `.json` / `.zip` templates, then compile publication-ready `.pdf`, `.epub`, or `.tex` files.
- **Universal Import, Export & Drag-and-Drop:** Round-trip `.scriv` bundles and `.scriv.zip` packages cleanly, or drag-and-drop folders and `.txt`, `.md`, `.rtf`, `.tex`, `.docx`, `.odt`, `.html`, `.epub`, and `.json` files directly into existing projects.
- **Drop-In Addons & Multi-Window App:** Extend Trithemius with drop-in folder addons (`addons/`) and work across dedicated native windows (`Trithemius.app`).

## Open Project Format

Every manuscript is stored locally as plain, human-readable `.json` files:

```text
projects/<project-slug>/
├── project.json        # Binder hierarchy, project settings & export configuration
├── entities.json       # Live characters, places, concepts & terms
├── docs/<id>.json      # Section content (structured rich-text JSON), synopsis & notes
├── blocks/<id>.json    # Reusable content blocks
└── templates/<id>/     # Project-specific publishing templates
```

## Requirements

- **Node.js** (v20+ recommended)
- **`xelatex`** (`lualatex` / `pdflatex` optional) for `.pdf` book typesetting
- **`pandoc`** for `.epub` compilation and `.docx` / `.odt` / `.md` / `.tex` / `.epub` conversion
- **`pdftoppm` & `pdfinfo`** for live `.pdf` spread preview rendering
- **`swiftc`** (Command Line Tools) on macOS to build `Trithemius.app`

## Getting Started

```bash
# Install dependencies
npm install

# Run server + client in development mode
npm run dev

# Build client & server bundles
npm run build

# Build & sign macOS Trithemius.app bundle
npm run build:macos

# Run the server test suite
npm test
```

## License

Licensed under the [MIT License](./LICENSE.md).
