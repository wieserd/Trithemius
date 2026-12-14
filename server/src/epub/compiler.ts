/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  Footnote,
  ProjectMeta,
  SpecialPageKind,
  TemplateDetail,
} from '../types.js';
import {
  buildResolveContext,
  collectDocImageAssets,
  collectEntityPortraitAssets,
  getBookAssetPath,
} from '../storage/projectStore.js';
import { flushFootnotesHtml, tipTapToHtml } from '../convert/tiptapHtml.js';
import { resolveBinary } from '../latex/compiler.js';
import {
  findSpecialNodeInZones,
  hasExplicitFrontMatter,
  projectNeedsToc,
  resolveBookTitle,
  resolveContinuationSeparator,
  resolveNodeRole,
  stripHeadingsFromTipTap,
} from '../latex/sectionRoles.js';
import { buildBookPrintCss, buildTitleAndCopyrightHtml } from '../print/htmlPrintEngine.js';

const execFileAsync = promisify(execFile);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEpubCss(template: TemplateDetail, project: ProjectMeta): string {
  const base = buildBookPrintCss(template, project, true);
  const customHtmlCss = template.customHtml?.css?.trim() ?? '';
  return `${base}\n${customHtmlCss}`.trim();
}

export async function compileProjectToEpub(
  project: ProjectMeta,
  docs: Map<string, DocumentData>,
  entities: Entity[],
  blocks: ContentBlock[],
  template: TemplateDetail,
  options: { includeToc?: boolean; includeCastList?: boolean; includeGlossary?: boolean; date?: string } = {},
  footnotes: Footnote[] = []
): Promise<{ epubBuffer: Buffer }> {
  const fnMode = project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous';
  const ctx = buildResolveContext(entities, blocks, footnotes);
  ctx.footnoteCollector = {
    mode: fnMode,
    epubMode: true,
    counter: 0,
    chapterEntries: [],
  };
  const dateText = options.date ?? new Date().toISOString().slice(0, 10);
  const bookTitle = resolveBookTitle(project);
  const wantsToc = projectNeedsToc(project, options.includeToc);
  const titleImg = project.settings.bookMeta?.titleImageFile;
  const { titlePageHtml, copyrightPageHtml } = buildTitleAndCopyrightHtml(
    project,
    template,
    dateText,
    titleImg ? titleImg : undefined
  );
  const parts: string[] = [];
  let hasEmittedContent = false;

  const selectForSection = (list: Entity[]): Entity[] => {
    const flagged = list.filter((e) => e.includeInCastList);
    return flagged.length > 0 ? flagged : list;
  };

  const renderEntitySectionHtml = (title: string, cls: string, list: Entity[]): string => {
    const items = list
      .map((ent) => {
        const aka = [
          ...(ent.variants ?? []).map((v) => v.value.trim()).filter(Boolean),
          ...(ent.aliases ?? []).map((a) => a.trim()).filter(Boolean),
        ].filter((v) => v.toLowerCase() !== ent.name.toLowerCase());
        const meta = [ent.kind !== 'character' ? ent.kind : '', aka.length > 0 ? `also: ${aka.join(', ')}` : '']
          .filter(Boolean)
          .join(' · ');
        const desc = ent.shortDescription || ent.notes || '';
        const attrs = (ent.attributes ?? [])
          .filter((a) => a.key.trim() && a.value.trim())
          .map((a) => `<em>${escapeHtml(a.key)}:</em> ${escapeHtml(a.value)}`)
          .join('; ');
        const details = [meta ? `<em>(${escapeHtml(meta)})</em>` : '', desc ? escapeHtml(desc) : '', attrs]
          .filter(Boolean)
          .join(' — ');
        return `<dt>${escapeHtml(ent.name)}</dt>${details ? `<dd>${details}</dd>` : ''}`;
      })
      .join('\n');
    return `<section class="${cls}"><h1 class="unnumbered">${escapeHtml(title)}</h1><dl>${items}</dl></section>`;
  };

  const renderSpecialEpubNode = (node: BinderNode, isFront: boolean): string => {
    const kind: SpecialPageKind = node.specialKind ?? (isFront ? 'custom' : 'afterword');
    if (kind === 'blank-page' || kind === 'index') return '';
    const docData = docs.get(node.id);
    const bodyHtml = docData ? tipTapToHtml(docData.doc, ctx).trim() : '';

    switch (kind) {
      case 'title-page':
        return titlePageHtml;
      case 'half-title':
        return `<section class="book-half-title">${bodyHtml || `<h1>${escapeHtml(bookTitle)}</h1>`}</section>`;
      case 'minor-title':
        return `<section class="book-minor-title">${bodyHtml || `<h1>${escapeHtml(bookTitle)}</h1>`}</section>`;
      case 'synopsis':
        return bodyHtml ? `<section class="book-synopsis">${bodyHtml}</section>` : '';
      case 'copyright':
        return bodyHtml
          ? `<section class="book-copyright-page">${bodyHtml}</section>`
          : copyrightPageHtml || `<section class="book-copyright-page"><p>Copyright © ${dateText.slice(0, 4)} ${escapeHtml(project.author || 'Anonymous')}</p></section>`;
      case 'dedication':
        return bodyHtml ? `<section class="book-dedication">${bodyHtml}</section>` : '';
      case 'epigraph':
        return bodyHtml ? `<section class="book-epigraph">${bodyHtml}</section>` : '';
      case 'toc':
        return '';
      case 'cast-list': {
        const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
        return chars.length > 0 ? renderEntitySectionHtml(node.title || 'Cast of Characters', 'cast-list', chars) : '';
      }
      case 'glossary': {
        const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        return nonChars.length > 0 ? renderEntitySectionHtml(node.title || 'Glossary', 'glossary', nonChars) : '';
      }
      default:
        return `<section><h1 class="unnumbered">${escapeHtml(node.title)}</h1>${bodyHtml}</section>`;
    }
  };

  if (hasExplicitFrontMatter(project)) {
    for (const node of project.frontMatter ?? []) {
      if (!node.includeInCompile) continue;
      if (node.type === 'doc') {
        const html = renderSpecialEpubNode(node, true);
        if (html) parts.push(html);
      }
    }
  } else {
    parts.push(titlePageHtml);
    if (copyrightPageHtml) parts.push(copyrightPageHtml);
  }

  const walk = (nodes: BinderNode[], depth: number) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;
      if (node.specialKind === 'blank-page') continue;

      const role = resolveNodeRole(node, depth, template);
      if (node.pageBreakBefore && hasEmittedContent) {
        parts.push('<div class="page-break"></div>');
      }

      switch (role) {
        case 'part':
          parts.push(`<h1 class="part">${escapeHtml(node.title || 'Part')}</h1>`);
          hasEmittedContent = true;
          break;
        case 'chapter': {
          const prevFootnotes = ctx.footnoteCollector ? flushFootnotesHtml(ctx.footnoteCollector) : '';
          if (prevFootnotes) parts.push(prevFootnotes);
          if (ctx.footnoteCollector && fnMode === 'per-chapter') {
            ctx.footnoteCollector.counter = 0;
          }
          parts.push(`<h1>${escapeHtml(node.title || 'Untitled')}</h1>`);
          hasEmittedContent = true;
          break;
        }
        case 'section': {
          const lvl = Math.min(6, Math.max(2, depth + 1));
          parts.push(`<h${lvl}>${escapeHtml(node.title || 'Untitled')}</h${lvl}>`);
          hasEmittedContent = true;
          break;
        }
        case 'frontmatter':
          if (node.title.trim()) {
            parts.push(`<h1 class="unnumbered unlisted">${escapeHtml(node.title)}</h1>`);
            hasEmittedContent = true;
          }
          break;
        case 'continuation': {
          if (hasEmittedContent && !node.pageBreakBefore) {
            const sep = resolveContinuationSeparator(node, template);
            if (sep === 'blank-line') {
              parts.push('<div class="scene-gap"></div>');
            } else if (sep === 'ornament') {
              const ornament = template.chapters.continuationOrnament || '* * *';
              parts.push(`<p class="scene-break">${escapeHtml(ornament)}</p>`);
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
          parts.push(html);
          hasEmittedContent = true;
        }
      }

      if (node.children && node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  };

  walk(project.binder, 0);
  const trailingFootnotes = ctx.footnoteCollector ? flushFootnotesHtml(ctx.footnoteCollector) : '';
  if (trailingFootnotes) {
    parts.push(trailingFootnotes);
  }

  for (const node of project.backMatter ?? []) {
    if (!node.includeInCompile) continue;
    if (node.type === 'doc') {
      const html = renderSpecialEpubNode(node, false);
      if (html) parts.push(html);
    }
  }

  const explicitCast = findSpecialNodeInZones(project, 'cast-list');
  const explicitGlossary = findSpecialNodeInZones(project, 'glossary');

  if (options.includeCastList && !explicitCast) {
    const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
    if (chars.length > 0) {
      parts.push(`<div class="page-break"></div>${renderEntitySectionHtml('Cast of Characters', 'cast-list', chars)}`);
    }
  }

  if (options.includeGlossary && !explicitGlossary) {
    const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    if (nonChars.length > 0) {
      parts.push(`<div class="page-break"></div>${renderEntitySectionHtml('Glossary', 'glossary', nonChars)}`);
    }
  }

  const htmlDoc = `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeHtml(
    template.typography.language || 'en'
  )}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(bookTitle)}</title>
</head>
<body>
${parts.join('\n\n')}
</body>
</html>`;

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-epub-'));
  try {
    const htmlPath = path.join(workDir, 'book.html');
    const cssPath = path.join(workDir, 'style.css');
    const outPath = path.join(workDir, 'book.epub');

    if (titleImg) {
      await fs.copyFile(getBookAssetPath(project.id, titleImg), path.join(workDir, path.basename(titleImg))).catch(() => {});
    }
    for (const asset of collectEntityPortraitAssets(project.id, entities)) {
      await fs.copyFile(asset.sourcePath, path.join(workDir, path.basename(asset.fileName))).catch(() => {});
    }
    for (const asset of collectDocImageAssets(project.id, docs, blocks)) {
      await fs.copyFile(asset.sourcePath, path.join(workDir, path.basename(asset.fileName))).catch(() => {});
    }

    await fs.writeFile(htmlPath, htmlDoc, 'utf-8');
    await fs.writeFile(cssPath, buildEpubCss(template, project), 'utf-8');

    const pandoc = await resolveBinary('pandoc');
    const args = [
      '-f',
      'html',
      '-t',
      'epub3',
      `--resource-path=${workDir}`,
      `--split-level=${template.epub.chapterSplitLevel === 2 ? 2 : 1}`,
      `--css=${cssPath}`,
      '--metadata',
      `title=${bookTitle}`,
      '--metadata',
      `author=${project.author || 'Anonymous'}`,
      '--metadata',
      `lang=${template.typography.language || 'en'}`,
      ...(options.date ? ['--metadata', `date=${options.date}`] : []),
      ...(wantsToc ? ['--toc', `--toc-depth=${template.chapters.tocDepth ?? 2}`] : []),
      '-o',
      outPath,
      htmlPath,
    ];

    await execFileAsync(pandoc, args, { maxBuffer: 20 * 1024 * 1024 });
    const epubBuffer = await fs.readFile(outPath);
    return { epubBuffer };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
