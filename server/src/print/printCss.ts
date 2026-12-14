/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ProjectMeta, TemplateDetail } from '../types.js';
import { resolveBookPagination, resolveBookTitle } from '../latex/sectionRoles.js';
import { normalizeBookDesign } from '../latex/bookPresets.js';
import { cssString, expandHeaderToken } from './types.js';

export function buildBookPrintCss(
  template: TemplateDetail,
  project: ProjectMeta,
  forEpub = false
): string {
  const design = normalizeBookDesign(template.design);
  const { page, typography, runningFurniture, epub } = template;
  const pagination = resolveBookPagination(project, template);
  const bookTitle = resolveBookTitle(project);
  const unit = page.unit === 'in' ? 'in' : 'mm';
  const bleed = Math.max(0, page.bleed || 0);
  const pw = `${(page.width + bleed * 2).toFixed(2)}${unit}`;
  const ph = `${(page.height + bleed * 2).toFixed(2)}${unit}`;
  const mInner = `${(page.margins.inner + bleed).toFixed(2)}${unit}`;
  const mOuter = `${(page.margins.outer + bleed).toFixed(2)}${unit}`;
  const mTop = `${(page.margins.top + bleed).toFixed(2)}${unit}`;
  const mBottom = `${(page.margins.bottom + bleed).toFixed(2)}${unit}`;

  const hLeft = expandHeaderToken(runningFurniture.headerLeft, project, bookTitle);
  const hRight = expandHeaderToken(runningFurniture.headerRight, project, bookTitle);
  const pn = runningFurniture.pageNumbers;

  const frontPageRule =
    pagination.numberingMode === 'roman-front'
      ? `@page frontmatter {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-center { content: counter(page, lower-roman); font-size: 8.5pt; color: #6b655d; }
}`
      : `@page frontmatter {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-left { content: none; }
  @bottom-right { content: none; }
  @bottom-center { content: none; }
}`;

  const pageRules = forEpub
    ? ''
    : `
@page {
  size: ${pw} ${ph};
  margin-top: ${mTop};
  margin-bottom: ${mBottom};
  margin-left: ${mInner};
  margin-right: ${mOuter};
}
@page :blank {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-left { content: none; }
  @bottom-right { content: none; }
  @bottom-center { content: none; }
}
${
  page.twoSided
    ? `
@page :left {
  margin-left: ${mOuter};
  margin-right: ${mInner};
  @top-left {
    content: "${cssString(hLeft)}";
    font-size: 8.5pt;
    font-style: italic;
    color: #6b655d;
  }
  ${pn === 'top-outer' ? '@top-left { content: counter(page); font-size: 8.5pt; }' : ''}
  ${pn === 'bottom-outer' ? '@bottom-left { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
  ${pn === 'bottom-center' ? '@bottom-center { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
}
@page :right {
  margin-left: ${mInner};
  margin-right: ${mOuter};
  @top-right {
    content: "${cssString(hRight)}";
    font-size: 8.5pt;
    font-style: italic;
    color: #6b655d;
  }
  ${pn === 'top-outer' ? '@top-right { content: counter(page); font-size: 8.5pt; }' : ''}
  ${pn === 'bottom-outer' ? '@bottom-right { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
  ${pn === 'bottom-center' ? '@bottom-center { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
}`
    : `
@page {
  @top-left { content: "${cssString(hLeft)}"; font-size: 8.5pt; font-style: italic; color: #6b655d; }
  @top-right { content: "${cssString(hRight)}"; font-size: 8.5pt; font-style: italic; color: #6b655d; }
  ${pn === 'bottom-center' ? '@bottom-center { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
  ${pn === 'bottom-outer' ? '@bottom-right { content: counter(page); font-size: 8.5pt; color: #6b655d; }' : ''}
  ${pn === 'top-outer' ? '@top-right { content: counter(page); font-size: 8.5pt; }' : ''}
}`
}
${frontPageRule}
@page titlepage {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-left { content: none; }
  @bottom-right { content: none; }
  @bottom-center { content: none; }
}
${
  runningFurniture.suppressOnChapterPages
    ? `@page chapterpage {
  @top-left { content: none; }
  @top-right { content: none; }
}`
    : ''
}
`;

  const bodyFontStack = `"${(typography.bodyFont || 'Georgia').replace(/"/g, '')}", Georgia, serif`;
  const headingFontStack = `"${(typography.headingFont || typography.bodyFont || 'Georgia').replace(/"/g, '')}", Georgia, serif`;

  const co = design.chapterOpener;
  const tp = design.titlePage;
  const hd = design.headings;

  const quoteRuleCss =
    design.quotes.style === 'accent-bar'
      ? `margin: 1em 0.5em; padding: 0.25em 0 0.25em 1em; border-left: 2.5px solid var(--book-accent-color); font-style: italic;`
      : design.quotes.style === 'tinted-box'
      ? `margin: 1em 0; padding: 0.8em 1em; background: rgba(47, 93, 138, 0.06); border-left: 2.5px solid var(--book-accent-color); border-radius: 3px; font-style: italic;`
      : `margin: 1em 1.6em; font-style: italic;`;

  return `
:root {
  --book-body-font: ${bodyFontStack};
  --book-heading-font: ${headingFontStack};
  --book-font-size: ${typography.fontSizePt || 11}pt;
  --book-line-height: ${typography.lineSpacing || 1.32};
  --book-text-color: ${design.colors.text};
  --book-heading-color: ${design.colors.heading};
  --book-accent-color: ${design.colors.accent};
  --book-page-width: ${pw};
  --book-page-height: ${ph};
  --book-margin-inner: ${mInner};
  --book-margin-outer: ${mOuter};
  --book-margin-top: ${mTop};
  --book-margin-bottom: ${mBottom};
}
${pageRules}
body {
  font-family: var(--book-body-font);
  font-size: var(--book-font-size);
  line-height: var(--book-line-height);
  color: var(--book-text-color);
  text-align: ${typography.textAlign};
  margin: 0;
}
p {
  margin-top: 0;
  margin-bottom: ${typography.paragraphSpacingEm ?? 0}em;
  text-indent: ${typography.firstLineIndentEm ?? 1.2}em;
  orphans: 2;
  widows: 2;
}
h1 + p, h2 + p, h3 + p, .chapter-header + p, .scene-break + p, blockquote p, .no-indent {
  text-indent: 0;
}
.book-title-page {
  page: titlepage;
  break-after: page;
  min-height: ${forEpub ? '70vh' : '82vh'};
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: ${tp.style === 'framed' ? '14mm' : '16mm 0 10mm'};
  border: ${tp.style === 'framed' ? '1.5pt solid var(--book-accent-color)' : 'none'};
  text-align: ${tp.style === 'modern-left' || tp.style === 'editorial-rule' ? 'left' : 'center'};
}
.book-title-page .book-title-top-rule {
  display: ${tp.style === 'editorial-rule' ? 'block' : 'none'};
  width: 100%;
  height: 2pt;
  background: var(--book-accent-color);
  margin-bottom: 8mm;
}
.book-title-page .book-title {
  font-family: var(--book-heading-font);
  font-size: ${tp.titleSizePt}pt;
  line-height: 1.15;
  font-weight: 700;
  color: var(--book-heading-color);
  text-transform: ${tp.uppercaseTitle ? 'uppercase' : 'none'};
  letter-spacing: ${tp.uppercaseTitle ? '0.06em' : '0'};
  margin: 0 0 4mm 0;
}
.book-title-page .book-subtitle {
  font-family: var(--book-heading-font);
  font-size: ${tp.subtitleSizePt}pt;
  font-style: italic;
  color: var(--book-text-color);
  margin: 0 0 5mm 0;
}
.book-title-page .book-title-rule {
  width: ${tp.style === 'modern-left' || tp.style === 'editorial-rule' ? '34%' : '42%'};
  height: 1pt;
  background: var(--book-accent-color);
  margin: ${tp.style === 'modern-left' || tp.style === 'editorial-rule' ? '3mm 0 5mm' : '3mm auto 5mm'};
}
.book-title-page .book-title-ornament {
  color: var(--book-accent-color);
  font-size: 15pt;
  margin: 4mm 0;
}
.book-title-page .book-title-image {
  max-width: 44%;
  max-height: 58mm;
  object-fit: contain;
  margin: ${tp.style === 'modern-left' || tp.style === 'editorial-rule' ? '6mm 0' : '6mm auto'};
}
.book-title-page .book-title-meta {
  margin-top: auto;
  font-size: 11pt;
}
.book-title-page .book-author {
  font-size: 13pt;
  font-weight: 600;
  color: var(--book-heading-color);
  margin-bottom: 3mm;
}
.book-title-page .book-imprint {
  font-size: 9.5pt;
  color: #5f5a53;
}
.book-copyright-page {
  page: titlepage;
  break-after: page;
  min-height: ${forEpub ? 'auto' : '82vh'};
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  font-size: 9pt;
  line-height: 1.45;
  color: #5c5750;
}
.book-copyright-page p {
  text-indent: 0;
  margin-bottom: 3pt;
}
.book-toc {
  break-after: page;
}
.book-toc h2 {
  font-family: var(--book-heading-font);
  color: var(--book-heading-color);
}
.book-toc ul {
  list-style: none;
  padding-left: 0;
}
.book-toc li {
  margin: 4pt 0;
}
.book-toc a {
  color: inherit;
  text-decoration: none;
}
.chapter-header {
  ${runningFurniture.suppressOnChapterPages && !forEpub ? 'page: chapterpage;' : ''}
  break-before: ${template.chapters.openOn === 'right' ? 'right' : 'page'};
  padding-top: ${Math.max(0, template.chapters.dropSpaceMm || 0)}mm;
  margin-bottom: 10mm;
  text-align: ${co.style === 'centered-ornament' ? 'center' : co.align};
}
.chapter-header .chapter-eyebrow {
  font-family: var(--book-heading-font);
  color: var(--book-accent-color);
  margin-bottom: 3mm;
  ${
    co.style === 'big-number'
      ? 'font-size: 42pt; font-weight: 700; line-height: 1;'
      : 'font-size: 9.5pt; letter-spacing: 0.14em; text-transform: uppercase;'
  }
}
.chapter-header h1 {
  font-family: var(--book-heading-font);
  font-size: ${co.sizePt}pt;
  line-height: 1.18;
  color: var(--book-heading-color);
  margin: 0;
  text-transform: ${co.uppercase ? 'uppercase' : 'none'};
  font-variant: ${co.smallCaps ? 'small-caps' : 'normal'};
}
.chapter-header .chapter-rule {
  height: 1pt;
  background: var(--book-accent-color);
  margin-top: 4mm;
}
.chapter-header .chapter-ornament {
  color: var(--book-accent-color);
  margin-top: 3.5mm;
  font-size: 11pt;
}
${
  co.dropCap
    ? `
.chapter-section > p:first-of-type::first-letter {
  float: left;
  font-size: 3.1em;
  line-height: 0.85;
  padding-right: 0.12em;
  padding-top: 0.04em;
  font-weight: 700;
  color: var(--book-accent-color);
}`
    : ''
}
.book-manuscript h1, .chapter-section h1:not(.chapter-title) {
  font-family: var(--book-heading-font);
  font-size: ${hd.h1SizePt}pt;
  color: var(--book-heading-color);
  font-weight: ${hd.bold ? '700' : '400'};
  font-style: ${hd.italic ? 'italic' : 'normal'};
  text-transform: ${hd.uppercase ? 'uppercase' : 'none'};
  border-bottom: ${hd.underlineRule ? '0.6pt solid var(--book-accent-color)' : 'none'};
  padding-bottom: ${hd.underlineRule ? '2pt' : '0'};
  break-after: avoid;
}
.book-manuscript h2 {
  font-family: var(--book-heading-font);
  font-size: ${hd.h2SizePt}pt;
  color: var(--book-heading-color);
  font-weight: ${hd.bold ? '700' : '400'};
  font-style: ${hd.italic ? 'italic' : 'normal'};
  text-transform: ${hd.uppercase ? 'uppercase' : 'none'};
  break-after: avoid;
}
.book-manuscript h3 {
  font-family: var(--book-heading-font);
  font-size: ${hd.h3SizePt}pt;
  color: var(--book-heading-color);
  font-weight: ${hd.bold ? '700' : '400'};
  font-style: ${hd.italic ? 'italic' : 'normal'};
  break-after: avoid;
}
blockquote {
  ${quoteRuleCss}
}
blockquote p {
  text-indent: 0;
}
.scene-break {
  text-align: center;
  margin: 1.4em 0;
  text-indent: 0;
  letter-spacing: 0.2em;
  color: var(--book-accent-color);
}
.scene-gap {
  height: 1.2em;
}
.page-start-odd {
  page-break-before: right;
  break-before: right;
}
.page-start-even {
  page-break-before: left;
  break-before: left;
}
.page-start-next {
  page-break-before: always;
  break-before: page;
}
.book-frontmatter {
  ${forEpub ? '' : 'page: frontmatter;'}
}
.book-manuscript {
  ${forEpub ? '' : `break-before: ${pagination.bodyStartOn === 'odd' ? 'right' : 'page'};`}
  ${!forEpub && pagination.numberingMode !== 'continuous-hidden' ? 'counter-reset: page 1;' : ''}
}
.book-half-title, .book-minor-title {
  ${forEpub ? '' : 'page: titlepage; min-height: 75vh;'}
  display: flex;
  flex-direction: column;
  justify-content: center;
  text-align: center;
  padding: 20mm 0;
}
.book-half-title h1 {
  font-family: var(--book-heading-font);
  font-size: ${Math.max(14, Math.round(tp.titleSizePt * 0.72))}pt;
  color: var(--book-heading-color);
  font-weight: 500;
}
.book-minor-title h1 {
  font-family: var(--book-heading-font);
  font-size: ${Math.max(13, Math.round(tp.titleSizePt * 0.65))}pt;
  color: var(--book-heading-color);
  font-weight: 500;
}
.book-synopsis {
  ${forEpub ? '' : 'page: titlepage;'}
  padding-top: 14mm;
  font-size: 9.5pt;
  line-height: 1.45;
}
.book-dedication {
  ${forEpub ? '' : 'page: titlepage;'}
  padding-top: 28%;
  text-align: right;
  font-style: italic;
}
.book-epigraph {
  ${forEpub ? '' : 'page: titlepage;'}
  padding-top: 24%;
  font-style: italic;
}
.book-blank-page {
  ${forEpub ? 'display: none;' : 'page: titlepage; min-height: 82vh; break-after: page;'}
}
.page-break {
  page-break-before: always;
  break-before: page;
}
.cast-list dl,
.glossary dl {
  margin: 0.8em 0;
}
.cast-list dt,
.glossary dt {
  font-weight: bold;
  margin-top: 0.7em;
  color: var(--book-heading-color);
}
.cast-list dd,
.glossary dd {
  margin: 0.2em 0 0 1.4em;
}
.entity-figure {
  margin: 1.2em auto;
  text-align: center;
  page-break-inside: avoid;
  break-inside: avoid;
}
.entity-figure img {
  display: block;
  margin: 0 auto;
  height: auto;
  max-height: 45vh;
  border-radius: 3px;
}
.entity-figure.size-small img {
  max-width: 35%;
}
.entity-figure.size-medium img {
  max-width: 60%;
}
.entity-figure.size-full img {
  max-width: 100%;
}
.entity-figure figcaption {
  margin-top: 0.4em;
  font-size: 0.85em;
  font-style: italic;
  opacity: 0.8;
}
.footnote-ref {
  font-size: 0.72em;
  vertical-align: super;
  line-height: 0;
  padding-left: 1px;
  color: var(--book-accent-color);
  text-decoration: none;
}
.book-footnotes {
  margin-top: 1.8em;
  padding-top: 0.8em;
  border-top: 0.6pt solid #c8c0b4;
  font-size: 0.85em;
  line-height: 1.38;
}
.book-footnote-item {
  margin: 0.3em 0;
  text-indent: 0;
}
.book-footnote-item p {
  margin: 0;
  text-indent: 0;
}
.footnote-num,
.footnote-backref {
  font-weight: 600;
  color: var(--book-accent-color);
  text-decoration: none;
  margin-right: 0.35em;
}
.doc-table-figure {
  margin: 1.2em auto;
  page-break-inside: avoid;
  break-inside: avoid;
}
.doc-table-figure figcaption {
  margin-top: 0.4em;
  font-size: 0.85em;
  font-style: italic;
  text-align: center;
  opacity: 0.8;
}
.doc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9em;
  margin: 0 auto;
}
.doc-table th,
.doc-table td {
  border: 0.6pt solid #c8c0b4;
  padding: 5px 8px;
  text-align: left;
  vertical-align: top;
}
.doc-table thead th {
  background: rgba(140, 59, 43, 0.08);
  font-weight: 700;
  color: var(--book-heading-color);
}
${epub.customCss || ''}
`.trim();
}
