# Setup, Development, Addons & macOS App

[Back to README](../README.md)

---

## Requirements

- **Node.js** (v20+ recommended) & `npm`
- **`xelatex`** (from TeX Live / MacTeX; `lualatex` or `pdflatex` optional) for `.pdf` book typesetting and `makeindex` for back-of-book indexes
- **`pandoc`** for `.epub` compilation and `.docx` / `.odt` / `.md` / `.tex` / `.epub` conversions
- **`pdftoppm` & `pdfinfo`** (`poppler`) for rendering live `.pdf` spread preview pages to PNG
- **`swiftc`** (Apple Command Line Tools) on macOS to compile `Trithemius.app` and `trithemius-html2pdf`

---

## Running & Building

```bash
# Install dependencies
npm install

# Start development server (port 4173) + Vite client HMR (port 5173)
npm run dev

# Build production client & server bundles
npm run build

# Run full backend integration test suite
npm test

# Start production server directly
npm start

# Build, bundle, and sign macOS Trithemius.app (outputs to dist/Trithemius.app)
npm run build:macos
```

---

## Repository Layout

```text
client/          # React 19 + TypeScript + TipTap 2 editor UI (Vite)
server/          # Express 5 API, local JSON stores, LaTeX/EPUB/WebKit/Import engines & tests
shared/types/    # Shared TypeScript interfaces for books, entities, blocks, footnotes, templates & settings
macos/           # Native Swift WKWebView multi-window wrapper (TrithemiusApp.swift) & WebKit PDF helper
templates/       # Built-in publishing templates (KDP 6x9, 5x8, Classic Book, Minimal, Technical, HTML Editorial)
addons/          # Drop-in external addon folders (example: addons/character-index)
docs/            # Feature & architecture guides
```

---

## Drop-In Addons

Place custom addon folders inside `addons/<addon-id>/` with an `addon.json` manifest and an ES module entry (`index.mjs`):

- **Supported Lifecycle Hooks:**
  - `onProjectOpen(ctx)`
  - `onDocumentSave(ctx, docId)`
  - `onBeforeExport(ctx, format)`
  - `run(ctx, input)` — triggered on demand from the Addons page (`/project/:id/addons`)

Each hook receives `ctx` containing `project`, `docs`, `entities`, `blocks`, and `resolvePlainText(doc)`. Faulty addons are isolated so they never block project opening or saving.

---

## Native macOS App (`macos/build-app.sh`)

Building on macOS compiles:
1. `server/bin/trithemius-html2pdf` (native WebKit paginated PDF printer)
2. `dist/Trithemius.app` (native Swift `WKWebView` app hosting the local Express studio server, Finder drag-and-drop bridge, native multi-window support, and ad-hoc code signature verification)
