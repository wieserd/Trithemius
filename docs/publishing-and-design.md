# Book Structure, Design Studio & Publishing

[Back to README](../README.md)

Trithemius treats manuscript structure and print/e-book typography as first-class citizens so drafts compile into publication-ready books without manual LaTeX hacking.

---

## 3-Zone Book Structure

Every project organizes documents into three clear zones inside the Structure sidebar:

1. **Front Matter:** Half-Title, Synopsis, Title Page, Copyright, Minor Title, Dedication, Epigraph, Table of Contents, Foreword, and Blank Pages — with one-click presets (*Classic Literary*, *Compact Novel*, *Nonfiction*).
2. **Manuscript (Body):** Hierarchical Parts, Chapters, and Scenes/Sections.
3. **Back Matter:** Afterword, auto-generated **Cast List**, **Glossary**, **Index** (`makeindex`), Colophon, Blank Pages, or Custom Appendices.

---

## Section Roles & Pagination Rules

Assign semantic compile roles per binder item or batch-update folders:
- **Part**, **Chapter**, **Sub-chapter / Section**, **Text-Only Part** (seamless prose continuation without heading, optional blank-line or `* * *` ornament separator), and **Front/Back Matter**.
- Control exact start rules (**Auto**, **Next Page**, **Odd / Recto**, **Even / Verso**) and page-numbering modes (continuous hidden front matter, restart body at page 1, or lowercase Roman front matter).

---

## Book Design Studio & Templates

Customize every visual detail in the interactive WYSIWYG **Book Design Studio** (`/project/:id/design`) and **Publish & Layout** workspace (`/project/:id/export`):
- **Trim Sizes & Mirrored Margins:** `6×9"` Paperback, `5×8"`, A5, A4, US Letter, or custom `mm`/`in` dimensions with inner gutter, outer, top, bottom margins, and bleed.
- **Typography & Chapter Openers:** Body font family & size, line spacing, paragraph indent/spacing, drop caps (`lettrine`), quote styling, chapter top drop, ornamental rules, and running headers/footers (`{{author}}`, `{{title}}`, `{{chapter}}`).
- **Dual PDF Rendering Engines:**
  - **XeLaTeX:** Classic book typesetting with full typographic precision, `\tableofcontents`, footnotes, and back-of-book index.
  - **HTML / CSS Print (Native WebKit):** Style books visually or upload custom `.css`, `.html`, or `.zip` print designs compiled via macOS WebKit (`trithemius-html2pdf`).
- **Portable Templates:** Built-in presets in `templates/` plus project-scoped or global `.json` / `.zip` template import and export.

---

## Live `.pdf` Spread Preview

Toggle the **PDF Preview** split pane alongside either the Writing Studio or the Book Design Studio:
- Inspect **2-page verso/recto book spreads** or single pages.
- Choose **Active Chapter** scope (fast draft proofing) or **Full Book** scope.
- Overlay **trim boxes** and **mirrored margin guides** directly onto rendered PNG page previews.

---

## Compile Targets

- **Print PDF (`.pdf`)** via XeLaTeX or WebKit HTML/CSS Print
- **EPUB 3 (`.epub`)** via Pandoc / structured XHTML packaging with cover/portraits & semantic footnotes
- **LaTeX Source (`.tex`)** standalone export
- **Print HTML (`.html`)** styled HTML output
- **Manuscript Package (`.scriv.zip`)** clean structural round-tripping
