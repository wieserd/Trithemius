/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  Footnote,
  PageStartRule,
  ProjectMeta,
  SpecialPageKind,
  TemplateDetail,
} from '../types.js';
import { buildResolveContext } from '../storage/projectStore.js';
import { flushFootnotesHtml, tipTapToHtml } from '../convert/tiptapHtml.js';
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
import { buildBookPrintCss } from './printCss.js';
import { escapeHtml, HtmlPrintOptions } from './types.js';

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
  options: HtmlPrintOptions = {},
  footnotes: Footnote[] = []
): string {
  const fnMode = project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous';
  const ctx = buildResolveContext(entities, blocks, footnotes);
  ctx.footnoteCollector = {
    mode: fnMode,
    epubMode: false,
    counter: 0,
    chapterEntries: [],
  };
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
      const chFootnotes = ctx.footnoteCollector ? flushFootnotesHtml(ctx.footnoteCollector) : '';
      if (chFootnotes) bodyChunks.push(chFootnotes);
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
          if (ctx.footnoteCollector && fnMode === 'per-chapter') {
            ctx.footnoteCollector.counter = 0;
          }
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
  const trailingFootnotes = ctx.footnoteCollector ? flushFootnotesHtml(ctx.footnoteCollector) : '';
  if (trailingFootnotes) bodyChunks.push(trailingFootnotes);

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
