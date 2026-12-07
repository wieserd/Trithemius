# Open Project Format, Import & Settings

[Back to README](../README.md)

Trithemius stores every manuscript locally on disk in plain, readable `.json` files — no proprietary binary database and no cloud lock-in.

---

## Local Project Layout

```text
projects/<project-slug>/
├── project.json          # Front Matter, Body & Back Matter trees, Trash, project settings & goals
├── entities.json         # Live characters, places, concepts, variants, pronouns & relationships
├── footnotes.json        # Spot-anchored footnotes and anchor contexts
├── docs/<id>.json        # Rich-text ProseMirror/TipTap JSON, synopsis, notes, status & word target
├── blocks/<id>.json      # Reusable content blocks (with folder & tag metadata)
├── assets/               # Entity portraits and book title images
└── templates/<id>/       # Project-scoped publishing templates (template.json + main.tex)
```

Global preferences (language, UI density, theme, editor font size, typewriter scroll, and smart typography default) live alongside projects in `app-settings.json`.

---

## Universal Import & Drag-and-Drop

Import existing drafts as new projects or drag files/folders straight into an open manuscript:

- **Supported Formats:** `.txt`, `.md`, `.rtf`, `.tex`, `.docx`, `.odt`, `.html`, `.epub`, `.json` (blocks), `.scriv` bundles, and `.scriv.zip` packages.
- **Positional Drop Targets:**
  - Drop onto the **Structure sidebar** (before/after any node or inside any chapter folder).
  - Drop onto the **divider between sections** in All view.
  - Drop directly onto an **existing section** to append text (with optional split-by-heading).
- **Manuscript Package Round-Tripping:** Clean import of `.scriv` folder structures, binder metadata, synopses/notes, and `.scriv.zip` export with XML validation.
- **Template Auto-Detection:** Imported LaTeX or manuscript headers can automatically seed project page setup and metadata.

---

## Interface Languages & Accessibility

Switch interface language live in **App Settings** (`/settings`):
- **English (`EN`)**
- **Deutsch (`GER`)**
- **Español (`ESP`)**
- **Italiano (`IT`)**
- **Русский (`RUS`)**

Also configure UI density (`comfortable` / `compact`), editor text size (`small` / `normal` / `large`), default font family (`serif` / `sans` / `mono`), default drafting view, color theme (`light` / `sepia` / `dark`), typewriter scroll, and smart typography.
