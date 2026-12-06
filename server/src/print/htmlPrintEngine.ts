import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  PageStartRule,
  ProjectMeta,
  SpecialPageKind,
  TemplateDetail,
} from '../types.js';
import { buildResolveContext, getAppRoot } from '../storage/projectStore.js';
import { tipTapToHtml } from '../convert/tiptapHtml.js';
import {
  findSpecialNodeInZones,
  hasExplicitFrontMatter,
  projectNeedsToc,
  resolveBookPagination,
  resolveBookTitle,
  resolveContinuationSeparator,
  resolveNodeRole,
  stripHeadingsFromTipTap,
} from '../latex/sectionRoles.js';
import { normalizeBookDesign } from '../latex/bookPresets.js';

const execFileAsync = promisify(execFile);

export interface HtmlPrintOptions {
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  date?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getStarterHtmlDesignTemplate(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>{{title}}</title>
  <style>
    /*
     * Trithemius Custom Book Design Starter
     * Any settings from Publish Studio are injected automatically as CSS variables:
     *   --book-body-font, --book-heading-font, --book-font-size, --book-line-height,
     *   --book-text-color, --book-heading-color, --book-accent-color,
     *   --book-page-width, --book-page-height, --book-margin-inner, --book-margin-outer,
     *   --book-margin-top, --book-margin-bottom
     */
    body {
      font-family: var(--book-body-font, "Georgia", serif);
      color: var(--book-text-color, #1e1b18);
      font-size: var(--book-font-size, 11pt);
      line-height: var(--book-line-height, 1.35);
    }

    .book-title-page {
      page: titlepage;
      break-after: page;
      min-height: 82vh;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 12mm 0;
    }

    .book-title-page h1.book-title {
      font-family: var(--book-heading-font, "Helvetica Neue", sans-serif);
      color: var(--book-heading-color, #183552);
      border-bottom: 2px solid var(--book-accent-color, #2f5d8a);
      padding-bottom: 6mm;
      margin-bottom: 5mm;
    }

    .chapter-header {
      break-before: right;
      margin-bottom: 12mm;
    }

    .chapter-header h1 {
      font-family: var(--book-heading-font, "Helvetica Neue", sans-serif);
      color: var(--book-heading-color, #183552);
    }

    blockquote {
      border-left: 3px solid var(--book-accent-color, #2f5d8a);
      padding-left: 1em;
      font-style: italic;
    }
  </style>
</head>
<body>
  {{title_page}}
  {{copyright_page}}
  {{toc}}
  <main class="book-manuscript">
    {{body}}
    {{cast_list}}
    {{glossary}}
  </main>
</body>
</html>
`;
}

function expandHeaderToken(raw: string | undefined, project: ProjectMeta, fallbackChapter: string): string {
  const bookTitle = resolveBookTitle(project);
  return (raw ?? '')
    .replaceAll('{{title}}', bookTitle)
    .replaceAll('{{author}}', project.author || 'Anonymous')
    .replaceAll('{{chapter}}', fallbackChapter)
    .trim();
}

function cssString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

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
${epub.customCss || ''}
`.trim();
}

export function buildTitleAndCopyrightHtml(
  project: ProjectMeta,
  template: TemplateDetail,
  dateText: string,
  titleImageSrc?: string
): { titlePageHtml: string; copyrightPageHtml: string; titleImageTag: string } {
  const design = normalizeBookDesign(template.design);
  const tp = design.titlePage;
  const meta = project.settings.bookMeta;
  const bookTitle = resolveBookTitle(project);
  const titleImageTag = titleImageSrc
    ? `<img src="${escapeHtml(titleImageSrc)}" alt="${escapeHtml(bookTitle)}" class="book-title-image" />`
    : '';
  const imprintParts = [meta?.publisher, meta?.edition, dateText].filter(Boolean);

  const titlePageHtml = `<section class="book-title-page style-${tp.style}">
    <div>
      <div class="book-title-top-rule"></div>
      <h1 class="book-title">${escapeHtml(bookTitle)}</h1>
      ${meta?.subtitle ? `<p class="book-subtitle">${escapeHtml(meta.subtitle)}</p>` : ''}
      ${tp.showRule ? '<div class="book-title-rule"></div>' : ''}
      ${tp.ornament?.trim() ? `<div class="book-title-ornament">${escapeHtml(tp.ornament)}</div>` : ''}
      ${titleImageTag}
    </div>
    <div class="book-title-meta">
      ${project.author ? `<div class="book-author">${escapeHtml(project.author)}</div>` : ''}
      ${imprintParts.length > 0 ? `<div class="book-imprint">${escapeHtml(imprintParts.join(' · '))}</div>` : ''}
    </div>
  </section>`;

  const buildCrLines = () =>
    [
      meta?.copyrightText?.trim() || `Copyright © ${dateText.slice(0, 4) || '2026'} ${project.author || 'Anonymous'}`,
      meta?.publisher ? `Published by ${meta.publisher}` : '',
      meta?.edition || '',
      meta?.isbn ? `ISBN: ${meta.isbn}` : '',
    ].filter(Boolean);

  let copyrightPageHtml = '';
  if (meta?.includeCopyrightPage || findSpecialNodeInZones(project, 'copyright')) {
    const lines = buildCrLines();
    copyrightPageHtml = `<section class="book-copyright-page">${lines
      .map((l) => `<p>${escapeHtml(l)}</p>`)
      .join('')}</section>`;
  }

  return { titlePageHtml, copyrightPageHtml, titleImageTag };
}

export function serializeProjectToPrintHtml(
  project: ProjectMeta,
  docs: Map<string, DocumentData>,
  entities: Entity[],
  blocks: ContentBlock[],
  template: TemplateDetail,
  options: HtmlPrintOptions = {}
): string {
  const ctx = buildResolveContext(entities, blocks);
  const design = normalizeBookDesign(template.design);
  const pagination = resolveBookPagination(project, template);
  const bookTitle = resolveBookTitle(project);
  const co = design.chapterOpener;
  const dateText = options.date ?? new Date().toISOString().slice(0, 10);
  const meta = project.settings.bookMeta;
  const wantsToc = projectNeedsToc(project, options.includeToc);

  const { titlePageHtml, copyrightPageHtml, titleImageTag } = buildTitleAndCopyrightHtml(
    project,
    template,
    dateText,
    meta?.titleImageFile ? meta.titleImageFile : undefined
  );

  const tocEntries: Array<{ id: string; title: string; level: number }> = [];
  const bodyChunks: string[] = [];
  let hasEmittedContent = false;
  let chapterNum = 0;
  let inChapterSection = false;

  const closeChapterSection = () => {
    if (inChapterSection) {
      bodyChunks.push('</section>');
      inChapterSection = false;
    }
  };

  const pageStartClass = (rule: PageStartRule | undefined, defaultRule?: PageStartRule): string => {
    const eff = rule && rule !== 'auto' ? rule : defaultRule ?? 'auto';
    if (eff === 'odd') return 'page-start-odd';
    if (eff === 'even') return 'page-start-even';
    if (eff === 'next') return 'page-start-next';
    return '';
  };

  const walk = (nodes: BinderNode[], depth: number) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;
      if (node.specialKind === 'blank-page') {
        closeChapterSection();
        bodyChunks.push('<div class="book-blank-page">&nbsp;</div>');
        hasEmittedContent = true;
        continue;
      }
      const role = resolveNodeRole(node, depth, template);
      const secId = `sec-${node.id}`;
      const explicitStart =
        node.pageStart && node.pageStart !== 'auto'
          ? node.pageStart
          : node.pageBreakBefore
          ? 'next'
          : undefined;

      if (explicitStart && hasEmittedContent && role !== 'chapter' && role !== 'part') {
        bodyChunks.push(`<div class="${pageStartClass(explicitStart)}"></div>`);
      }

      switch (role) {
        case 'part': {
          closeChapterSection();
          const startCls = pageStartClass(explicitStart, pagination.partStartOn);
          tocEntries.push({ id: secId, title: node.title || 'Part', level: 1 });
          bodyChunks.push(`<header id="${secId}" class="chapter-header ${startCls}"><h1 class="chapter-title">${escapeHtml(node.title || 'Part')}</h1></header>`);
          hasEmittedContent = true;
          break;
        }
        case 'chapter': {
          closeChapterSection();
          chapterNum++;
          const startCls = pageStartClass(explicitStart, pagination.chapterStartOn);
          tocEntries.push({ id: secId, title: node.title || `Chapter ${chapterNum}`, level: 1 });
          const eyebrow =
            template.chapters.showNumbers !== false
              ? co.style === 'big-number'
                ? String(chapterNum)
                : `Chapter ${chapterNum}`
              : '';
          bodyChunks.push(`<section class="chapter-section ${startCls}">`);
          inChapterSection = true;
          bodyChunks.push(
            `<header id="${secId}" class="chapter-header style-${co.style}">${
              eyebrow ? `<div class="chapter-eyebrow">${escapeHtml(eyebrow)}</div>` : ''
            }<h1 class="chapter-title">${escapeHtml(node.title || 'Untitled')}</h1>${
              co.style === 'editorial-rule' ? '<div class="chapter-rule"></div>' : ''
            }${
              co.style === 'centered-ornament' && co.ornament?.trim()
                ? `<div class="chapter-ornament">${escapeHtml(co.ornament)}</div>`
                : ''
            }</header>`
          );
          hasEmittedContent = true;
          break;
        }
        case 'section': {
          const lvl = Math.min(6, Math.max(2, depth + 1));
          if (lvl <= (template.chapters.tocDepth ?? 2)) {
            tocEntries.push({ id: secId, title: node.title || 'Untitled', level: lvl });
          }
          bodyChunks.push(`<h${lvl} id="${secId}">${escapeHtml(node.title || 'Untitled')}</h${lvl}>`);
          hasEmittedContent = true;
          break;
        }
        case 'frontmatter': {
          closeChapterSection();
          if (node.title.trim()) {
            bodyChunks.push(`<h1 id="${secId}" class="unnumbered">${escapeHtml(node.title)}</h1>`);
            hasEmittedContent = true;
          }
          break;
        }
        case 'continuation': {
          if (hasEmittedContent && !explicitStart) {
            const sep = resolveContinuationSeparator(node, template);
            if (sep === 'blank-line') {
              bodyChunks.push('<div class="scene-gap"></div>');
            } else if (sep === 'ornament') {
              const ornament = template.chapters.continuationOrnament || '* * *';
              bodyChunks.push(`<p class="scene-break">${escapeHtml(ornament)}</p>`);
            }
          }
          break;
        }
      }

      const docData = docs.get(node.id);
      if (docData) {
        const docToRender =
          role === 'continuation' && template.chapters.stripContinuationHeadings !== false
            ? stripHeadingsFromTipTap(docData.doc)
            : docData.doc;
        const html = tipTapToHtml(docToRender, ctx);
        if (html.trim()) {
          bodyChunks.push(html);
          hasEmittedContent = true;
        }
      }

      if (node.children?.length) {
        walk(node.children, depth + 1);
      }
    }
  };

  walk(project.binder, 0);
  closeChapterSection();

  const tocHtml =
    wantsToc && tocEntries.length > 0
      ? `<nav class="book-toc"><h2>Contents</h2><ul>${tocEntries
          .map(
            (e) =>
              `<li style="margin-left:${(e.level - 1) * 14}px"><a href="#${escapeHtml(e.id)}">${escapeHtml(
                e.title
              )}</a></li>`
          )
          .join('')}</ul></nav>`
      : '';

  const selectForSection = (list: Entity[]): Entity[] => {
    const flagged = list.filter((e) => e.includeInCastList);
    return flagged.length > 0 ? flagged : list;
  };
  const renderEntityListHtml = (heading: string, cls: string, list: Entity[]): string => {
    const items = list
      .map((ent) => {
        const desc = ent.shortDescription || ent.notes || '';
        const attrs = (ent.attributes ?? [])
          .filter((a) => a.key.trim() && a.value.trim())
          .map((a) => `<em>${escapeHtml(a.key)}:</em> ${escapeHtml(a.value)}`)
          .join('; ');
        const details = [desc ? escapeHtml(desc) : '', attrs].filter(Boolean).join(' — ');
        return `<dt>${escapeHtml(ent.name)}</dt>${details ? `<dd>${details}</dd>` : ''}`;
      })
      .join('\n');
    return `<section class="${cls}"><h1>${escapeHtml(heading)}</h1><dl>${items}</dl></section>`;
  };

  const renderSpecialHtmlNode = (node: BinderNode, isFirstFront: boolean, isFront: boolean): string => {
    const kind: SpecialPageKind = node.specialKind ?? (isFront ? 'custom' : 'afterword');
    const defaultStart: PageStartRule =
      kind === 'half-title' || kind === 'title-page' || kind === 'minor-title' || kind === 'toc'
        ? 'odd'
        : 'next';
    const cls = isFirstFront ? '' : pageStartClass(node.pageStart, defaultStart);
    const rawHtml = docs.get(node.id) ? tipTapToHtml(docs.get(node.id)!.doc, ctx).trim() : '';

    switch (kind) {
      case 'blank-page':
        return '<div class="book-blank-page">&nbsp;</div>';
      case 'title-page':
        return `<div class="${cls}">${titlePageHtml}</div>`;
      case 'half-title':
        return `<section class="book-half-title ${cls}">${rawHtml || `<h1>${escapeHtml(bookTitle)}</h1>`}</section>`;
      case 'minor-title':
        return `<section class="book-minor-title ${cls}">${
          rawHtml || `<h1>${escapeHtml(bookTitle)}</h1>${meta?.subtitle ? `<p><em>${escapeHtml(meta.subtitle)}</em></p>` : ''}`
        }</section>`;
      case 'synopsis':
        return `<section class="book-synopsis ${cls}">${rawHtml || `<p><em>${escapeHtml(node.title)}</em></p>`}</section>`;
      case 'copyright':
        return rawHtml
          ? `<section class="book-copyright-page ${cls}">${rawHtml}</section>`
          : `<div class="${cls}">${copyrightPageHtml}</div>`;
      case 'dedication':
        return `<section class="book-dedication ${cls}">${rawHtml || `<p>${escapeHtml(node.title)}</p>`}</section>`;
      case 'epigraph':
        return `<section class="book-epigraph ${cls}">${rawHtml || `<blockquote>${escapeHtml(node.title)}</blockquote>`}</section>`;
      case 'toc':
        return tocHtml ? `<div class="${cls}">${tocHtml}</div>` : '';
      case 'cast-list': {
        const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
        return chars.length > 0 ? `<div class="${cls}">${renderEntityListHtml(node.title || 'Cast of Characters', 'cast-list', chars)}</div>` : '';
      }
      case 'glossary': {
        const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        return nonChars.length > 0 ? `<div class="${cls}">${renderEntityListHtml(node.title || 'Glossary', 'glossary', nonChars)}</div>` : '';
      }
      default:
        return `<section class="${cls}"><h1>${escapeHtml(node.title)}</h1>${rawHtml}</section>`;
    }
  };

  let frontMatterHtml = '';
  let renderedTitleBlock = titlePageHtml;
  let renderedCopyrightBlock = copyrightPageHtml;
  let renderedTocBlock = tocHtml;

  if (hasExplicitFrontMatter(project)) {
    const fmParts: string[] = [];
    let firstFm = true;
    for (const node of project.frontMatter ?? []) {
      if (!node.includeInCompile) continue;
      if (node.type === 'doc') {
        const chunk = renderSpecialHtmlNode(node, firstFm, true);
        if (chunk) {
          fmParts.push(chunk);
          firstFm = false;
        }
      }
    }
    frontMatterHtml = `<div class="book-frontmatter">${fmParts.join('\n')}</div>`;
    renderedTitleBlock = frontMatterHtml;
    renderedCopyrightBlock = '';
    renderedTocBlock = '';
  } else {
    frontMatterHtml = `<div class="book-frontmatter">${titlePageHtml}${copyrightPageHtml}${tocHtml}</div>`;
  }

  for (const node of project.backMatter ?? []) {
    if (!node.includeInCompile) continue;
    if (node.type === 'doc') {
      const chunk = renderSpecialHtmlNode(node, false, false);
      if (chunk) bodyChunks.push(chunk);
    }
  }

  const explicitCast = findSpecialNodeInZones(project, 'cast-list');
  const explicitGlossary = findSpecialNodeInZones(project, 'glossary');

  const castListHtml =
    options.includeCastList && !explicitCast
      ? (() => {
          const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
          return chars.length > 0 ? `<div class="page-break"></div>${renderEntityListHtml('Cast of Characters', 'cast-list', chars)}` : '';
        })()
      : '';

  const glossaryHtml =
    options.includeGlossary && !explicitGlossary
      ? (() => {
          const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
            a.name.localeCompare(b.name)
          );
          return nonChars.length > 0 ? `<div class="page-break"></div>${renderEntityListHtml('Glossary', 'glossary', nonChars)}` : '';
        })()
      : '';

  const baseCss = buildBookPrintCss(template, project, false);
  const customCss = template.customHtml?.css?.trim() ?? '';
  const combinedCss = `${baseCss}\n${customCss}`.trim();
  const bodyHtml = bodyChunks.join('\n\n');

  if (template.customHtml?.html?.trim()) {
    let custom = template.customHtml.html;
    const injectedStyle = `<style data-trithemius-base>\n${combinedCss}\n</style>`;
    if (custom.includes('{{book_css}}')) {
      custom = custom.replaceAll('{{book_css}}', combinedCss);
    } else if (custom.includes('</head>')) {
      custom = custom.replace('</head>', `${injectedStyle}\n</head>`);
    } else {
      custom = `${injectedStyle}\n${custom}`;
    }

    return custom
      .replaceAll('{{title}}', escapeHtml(bookTitle))
      .replaceAll('{{subtitle}}', escapeHtml(meta?.subtitle || ''))
      .replaceAll('{{author}}', escapeHtml(project.author || 'Anonymous'))
      .replaceAll('{{publisher}}', escapeHtml(meta?.publisher || ''))
      .replaceAll('{{edition}}', escapeHtml(meta?.edition || ''))
      .replaceAll('{{date}}', escapeHtml(dateText))
      .replaceAll('{{title_image}}', titleImageTag)
      .replaceAll('{{title_page}}', renderedTitleBlock)
      .replaceAll('{{copyright_page}}', renderedCopyrightBlock)
      .replaceAll('{{toc}}', renderedTocBlock)
      .replaceAll('{{body}}', bodyHtml)
      .replaceAll('{{cast_list}}', castListHtml)
      .replaceAll('{{glossary}}', glossaryHtml);
  }

  return `<!DOCTYPE html>
<html lang="${escapeHtml(template.typography.language || 'en')}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(bookTitle)}</title>
  <style>
${combinedCss}
  </style>
</head>
<body>
  ${frontMatterHtml}
  <main class="book-manuscript">
    ${bodyHtml}
    ${castListHtml}
    ${glossaryHtml}
  </main>
</body>
</html>`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function toPoints(val: number, unit: 'mm' | 'in'): number {
  return unit === 'in' ? val * 72 : (val * 72) / 25.4;
}

async function resolveNativeHtmlToPdfBinary(): Promise<string> {
  const candidates = [
    path.join(getAppRoot(), 'server', 'bin', 'trithemius-html2pdf'),
    path.resolve(__dirname, '..', '..', 'bin', 'trithemius-html2pdf'),
    path.resolve(__dirname, '..', 'bin', 'trithemius-html2pdf'),
  ];
  for (const c of candidates) {
    try {
      await fs.access(c);
      return c;
    } catch {
      // continue
    }
  }
  throw new Error(
    'Native WebKit PDF helper (server/bin/trithemius-html2pdf) not found. Run macOS bundle build first.'
  );
}

export async function compileHtmlToPdfNative(
  htmlContent: string,
  template?: TemplateDetail,
  templateDir?: string,
  extraAssets?: Array<{ fileName: string; sourcePath: string }>
): Promise<{ pdfBuffer: Buffer; html: string }> {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-webkit-pdf-'));
  try {
    if (templateDir) {
      const entries = await fs.readdir(templateDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name === 'template.json' || entry.name === 'main.tex') continue;
        const src = path.join(templateDir, entry.name);
        const dest = path.join(workDir, entry.name);
        if (entry.isDirectory()) {
          await fs.cp(src, dest, { recursive: true });
        } else if (entry.isFile()) {
          await fs.copyFile(src, dest);
        }
      }
    }

    for (const asset of extraAssets ?? []) {
      const safeName = path.basename(asset.fileName);
      if (!safeName) continue;
      await fs.copyFile(asset.sourcePath, path.join(workDir, safeName)).catch(() => {});
    }

    // Use NSPrintInfo margins cleanly without double @page margins in WKWebView printOperation
    const printNormalizedHtml = htmlContent.includes('</head>')
      ? htmlContent.replace('</head>', '<style>@page { margin: 0 !important; }</style>\n</head>')
      : `<style>@page { margin: 0 !important; }</style>\n${htmlContent}`;

    const htmlPath = path.join(workDir, 'book.html');
    const outPdfPath = path.join(workDir, 'book.pdf');
    await fs.writeFile(htmlPath, printNormalizedHtml, 'utf-8');

    const unit: 'mm' | 'in' = template?.page.unit === 'in' ? 'in' : 'mm';
    const bleed = Math.max(0, template?.page.bleed ?? 0);
    const widthPt = toPoints((template?.page.width ?? 152.4) + bleed * 2, unit);
    const heightPt = toPoints((template?.page.height ?? 228.6) + bleed * 2, unit);
    const topPt = toPoints((template?.page.margins.top ?? 18) + bleed, unit);
    const bottomPt = toPoints((template?.page.margins.bottom ?? 20) + bleed, unit);
    const leftPt = toPoints((template?.page.margins.inner ?? 19) + bleed, unit);
    const rightPt = toPoints((template?.page.margins.outer ?? 15) + bleed, unit);

    const bin = await resolveNativeHtmlToPdfBinary();
    await execFileAsync(
      bin,
      [
        htmlPath,
        outPdfPath,
        widthPt.toFixed(2),
        heightPt.toFixed(2),
        topPt.toFixed(2),
        bottomPt.toFixed(2),
        leftPt.toFixed(2),
        rightPt.toFixed(2),
      ],
      { timeout: 35000, maxBuffer: 5 * 1024 * 1024 }
    );

    const pdfBuffer = await fs.readFile(outPdfPath);
    return { pdfBuffer, html: htmlContent };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
