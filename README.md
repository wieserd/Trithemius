<div align="center">
  <img src="macos/AppIcon.png" alt="Trithemius" width="160" />
  <h1>Trithemius</h1>
  <p><em>A calm, local-first writing studio for books, essays, and structured manuscripts.</em></p>
</div>

---

## Features

- **Continuous & Focused Writing:** Scroll seamlessly through your entire manuscript in **All** view with light section dividers and inline section insertion, or switch to **Focus** view for distraction-free single-section drafting.
- **Live Structure Sidebar & Miller Columns:** Follow your current position as you scroll, jump anywhere with `⌘K`, and organize chapters, sections, and notes in a dedicated Structure view.
- **Live Entities & Reusable Blocks:** Insert `@` entity references (characters, places, terms) that stay live across every document when renamed, and embed `/` reusable content blocks anywhere in your book.
- **Paperback PDF & EPUB 3 Publishing:** Configure trim sizes (6×9", 5×8", A5, A4, US Letter), mirrored gutter margins, bleed, typography, and running headers via portable `.json` / `.zip` publishing templates, then compile publication-ready **PDF** (via XeLaTeX) or **EPUB 3** (via Pandoc).
- **Scrivener 3 & Universal Import/Export:** Round-trip `.scriv` bundles cleanly and import `.txt`, `.md`, `.tex`, and `.docx` files directly into projects.
- **Drop-In Addons & Multi-Window macOS App:** Extend Trithemius with drop-in folder addons (`addons/`) and work across dedicated native macOS windows (`Trithemius.app`).

## Open Project Format

Every manuscript is stored locally as plain, human-readable JSON files:

```text
projects/<project-slug>/
├── project.json        # Binder hierarchy, project settings & export configuration
├── entities.json       # Live characters, places, concepts & terms
├── docs/<id>.json      # Section content (TipTap JSON), synopsis & notes
├── blocks/<id>.json    # Reusable content blocks
└── templates/<id>/     # Project-specific publishing templates
```

## Requirements

- **Node.js** (v20+ recommended)
- **TeX Live (`xelatex`)** for paperback & book PDF typesetting
- **Pandoc** for EPUB 3 compilation and universal document imports
- **Xcode Command Line Tools (`swiftc`)** on macOS to build `Trithemius.app`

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
