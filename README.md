<div align="center">
  <img src="docs/header.jpg" alt="Trithemius" width="760" />
  <h1>Trithemius</h1>
  <p><em>A calm, local-first writing studio for books, essays, and structured manuscripts.</em></p>
</div>

---

Named after **Johannes Trithemius** (1462–1516) — Benedictine abbot, Renaissance humanist, bibliographer, and famed magus of hidden writing whose *Steganographia* and *Polygraphia* helped found modern cryptography.

## At a Glance

- **Focused Writing Studio:** Draft in **All**, **Focus**, or template-styled **Print** mode across **Light**, **Sepia**, and **Dark** themes with Typewriter Scroll, smart quotes/dashes (`EN` / `DE` / Guillemets), Find & Replace (`⌘F` / `⌘⇧F`), Split/Merge sections, and daily word goals.
- **Live Entities, Reusable Blocks & Spot Footnotes:** Reference `@` characters/terms that rename everywhere, embed `/` reusable blocks with click-outside inline editing and drag-and-drop reordering, and attach non-destructive spot footnotes.
- **3-Zone Book Structure & Design Studio:** Organize Front Matter, Body, and Back Matter (Cast List, Glossary, Index), configure mirrored paperback trim & margins, and inspect live 2-page `.pdf` spread proofs.
- **Publication-Ready Export & Universal Import:** Compile `.pdf` (XeLaTeX or WebKit HTML/CSS), `.epub`, `.tex`, `.html`, and `.scriv.zip`, or drag-and-drop `.txt`, `.md`, `.rtf`, `.tex`, `.docx`, `.odt`, `.html`, `.epub`, and `.scriv` bundles.
- **Local-First & Extensible:** Every project stays in plain, readable `.json` files with multi-language UI (`EN` / `DE` / `ES` / `IT` / `RU`), drop-in addons, and a native macOS multi-window app (`Trithemius.app`).

## Documentation

- [Writing Studio & Editor Features](./docs/writing-studio.md) — Drafting modes, themes, Smart Typography, Find & Replace, Split/Merge, goals, and shortcuts
- [Live Entities, Reusable Blocks & Footnotes](./docs/entities-blocks-footnotes.md) — `@` entity mentions, `/` modular blocks with nesting guardrails, and spot footnotes
- [Book Structure, Design Studio & Publishing](./docs/publishing-and-design.md) — Front/Body/Back zones, pagination rules, templates, and live `.pdf` spread preview
- [Open Project Format, Import & Settings](./docs/import-export-and-storage.md) — Local `.json` layout, universal drag-and-drop import, and app preferences
- [Setup, Development, Addons & macOS App](./docs/setup-and-development.md) — Requirements, npm scripts, architecture, drop-in addons, and macOS packaging

## Quick Start

```bash
npm install
npm run dev          # Start server + client in development mode
npm run build:macos  # Build & sign macOS Trithemius.app
```

See [Setup & Development](./docs/setup-and-development.md) for prerequisites (`xelatex`, `pandoc`, `poppler`, `swiftc`) and test commands.

## License

Created by Daniel Wieser and shared under the [MIT License](./LICENSE.md).  
Get the latest version: <https://github.com/wieserd/Trithemius>
