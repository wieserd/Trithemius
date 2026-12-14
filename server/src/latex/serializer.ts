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
  TipTapMark,
  TipTapNode,
} from '../types.js';
import {
  findSpecialNodeInZones,
  hasExplicitFrontMatter,
  projectNeedsIndex,
  projectNeedsToc,
  resolveBookPagination,
  resolveBookTitle,
  resolveContinuationSeparator,
  resolveNodeRole,
  stripHeadingsFromTipTap,
} from './sectionRoles.js';
import { resolveEntityLabel } from '../convert/entityHelpers.js';
import { normalizeBookDesign } from './bookPresets.js';

export interface LatexOptions {
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  includeIndex?: boolean;
  date?: string;
}

export function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\$/g, '\\$')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

export function escapeLatexSingleLine(text: string): string {
  return escapeLatex(text.replace(/\r?\n+/g, ' ').trim());
}

function escapeLatexUrl(url: string): string {
  return url
    .trim()
    .replace(/\\/g, '%5C')
    .replace(/#/g, '\\#')
    .replace(/%/g, '\\%')
    .replace(/\{/g, '%7B')
    .replace(/\}/g, '%7D');
}

function wrapMarks(latexText: string, marks?: TipTapMark[]): string {
  if (!marks || marks.length === 0) return latexText;
  let out = latexText;
  for (const m of marks) {
    switch (m.type) {
      case 'bold':
        out = `\\textbf{${out}}`;
        break;
      case 'italic':
        out = `\\textit{${out}}`;
        break;
      case 'underline':
        out = `\\underline{${out}}`;
        break;
      case 'strike':
        out = `\\sout{${out}}`;
        break;
      case 'code':
        out = `\\texttt{${out}}`;
        break;
      case 'link': {
        const href = String(m.attrs?.href ?? '').trim();
        if (/^(https?:|mailto:)/i.test(href)) {
          out = `\\href{${escapeLatexUrl(href)}}{${out}}`;
        }
        break;
      }
    }
  }
  return out;
}

function headingCommand(topLevel: 'chapter' | 'section', depth: number): string {
  if (topLevel === 'chapter') {
    if (depth <= 0) return 'chapter';
    if (depth === 1) return 'section';
    if (depth === 2) return 'subsection';
    return 'subsubsection';
  }
  if (depth <= 0) return 'section';
  if (depth === 1) return 'subsection';
  return 'subsubsection';
}

interface SerializeLatexContext {
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  footnotes: Map<string, Footnote>;
  visited: Set<string>;
  topLevel: 'chapter' | 'section';
  baseDepth: number;
  includeIndex?: boolean;
  dropCapNextPara?: { active: boolean };
}

function serializeInlineToLatex(
  nodes: TipTapNode[] | undefined,
  ctx: SerializeLatexContext,
  options: { allowLineBreaks: boolean }
): string {
  if (!nodes || nodes.length === 0) return '';

  if (!options.allowLineBreaks) {
    return nodes
      .map((c) => (c.type === 'hardBreak' ? ' ' : serializeTipTapToLatex(c, ctx)))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const rawSegments: string[] = [''];
  for (const child of nodes) {
    if (child.type === 'hardBreak') {
      rawSegments.push('');
    } else {
      rawSegments[rawSegments.length - 1] += serializeTipTapToLatex(child, ctx);
    }
  }

  let start = 0;
  while (start < rawSegments.length && !rawSegments[start].trim()) start++;
  let end = rawSegments.length - 1;
  while (end >= start && !rawSegments[end].trim()) end--;
  if (start > end) return '';

  let out = '';
  let sawEmptyGap = false;
  for (let i = start; i <= end; i++) {
    const seg = rawSegments[i].trim();
    if (!seg) {
      sawEmptyGap = true;
      continue;
    }
    if (!out) {
      out = seg;
    } else {
      out += sawEmptyGap ? `\n\n${seg}` : `\\\\{}\n${seg}`;
    }
    sawEmptyGap = false;
  }
  return out;
}

function escapeLatexIndexKey(text: string): string {
  return escapeLatexSingleLine(text)
    .replace(/"/g, '""')
    .replace(/([!@|])/g, '"$1');
}

export function serializeTipTapToLatex(
  node: TipTapNode,
  ctx: SerializeLatexContext
): string {
  const serializeChildren = (sep = '') =>
    (node.content ?? []).map((c) => serializeTipTapToLatex(c, ctx)).join(sep);

  switch (node.type) {
    case 'doc':
      return (node.content ?? [])
        .map((c) => serializeTipTapToLatex(c, ctx).trim())
        .filter(Boolean)
        .join('\n\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    case 'paragraph': {
      const rawLine = serializeInlineToLatex(node.content, ctx, { allowLineBreaks: true });
      if (ctx.dropCapNextPara?.active && rawLine.trim()) {
        ctx.dropCapNextPara.active = false;
        const firstChild = node.content?.[0];
        if (firstChild?.type === 'text' && !firstChild.marks?.length && firstChild.text) {
          const m = /^\s*([A-Za-z])([A-Za-z'-]*)(.*)$/s.exec(firstChild.text);
          if (m) {
            const restNodes: TipTapNode[] = [
              ...(m[3] ? [{ type: 'text', text: m[3] }] : []),
              ...(node.content?.slice(1) ?? []),
            ];
            const tailTex = serializeInlineToLatex(restNodes, ctx, { allowLineBreaks: true });
            return `\\lettrine[lines=2,findent=2pt,nindent=0pt]{\\color{trithAccent}${escapeLatex(m[1])}}{${escapeLatex(m[2])}}${tailTex}`;
          }
        }
      }
      return rawLine;
    }
    case 'heading': {
      const inner = serializeInlineToLatex(node.content, ctx, { allowLineBreaks: false });
      if (!inner) return '';
      const level = Math.max(1, Number(node.attrs?.level ?? 1));
      const cmd = headingCommand(ctx.topLevel, ctx.baseDepth + level - 1);
      return `\\${cmd}{${inner}}`;
    }
    case 'blockquote': {
      const parts = (node.content ?? [])
        .map((c) => serializeTipTapToLatex(c, ctx).trim())
        .filter(Boolean);
      if (parts.length === 0) return '';
      return `\\begin{quote}\n${parts.join('\n\n')}\n\\end{quote}`;
    }
    case 'bulletList': {
      const items = (node.content ?? [])
        .map((c) => serializeTipTapToLatex(c, ctx).trim())
        .filter(Boolean);
      if (items.length === 0) return '';
      return `\\begin{itemize}\n${items.map((item) => `  ${item}`).join('\n')}\n\\end{itemize}`;
    }
    case 'orderedList': {
      const items = (node.content ?? [])
        .map((c) => serializeTipTapToLatex(c, ctx).trim())
        .filter(Boolean);
      if (items.length === 0) return '';
      return `\\begin{enumerate}\n${items.map((item) => `  ${item}`).join('\n')}\n\\end{enumerate}`;
    }
    case 'listItem': {
      const parts = (node.content ?? [])
        .map((c) => serializeTipTapToLatex(c, ctx).trim())
        .filter(Boolean);
      if (parts.length === 0) return '';
      return `  \\item ${parts.join('\n\n  ')}`;
    }
    case 'codeBlock': {
      const raw = (node.content ?? []).map((c) => c.text ?? '').join('');
      const safe = raw.replace(/\\end\{verbatim\}/g, '\\end {verbatim}');
      return `\\begin{verbatim}\n${safe}\n\\end{verbatim}`;
    }
    case 'horizontalRule':
      return `\\par\\bigskip\\hrule\\bigskip\\par`;
    case 'hardBreak':
      return '';
    case 'text': {
      if (node.marks?.some((m) => m.type === 'revDelete')) return '';
      const cleanText = (node.text ?? '').replace(/\r?\n+/g, ' ');
      return wrapMarks(escapeLatex(cleanText), node.marks);
    }
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const ent = ctx.entities.get(entityId);
      const label = escapeLatexSingleLine(resolveEntityLabel(ent, node.attrs));
      const field = typeof node.attrs?.field === 'string' ? node.attrs.field : '';
      if (ctx.includeIndex && ent?.includeInIndex && label && field !== 'pronoun') {
        return `${label}\\index{${escapeLatexIndexKey(ent.name)}}`;
      }
      return label;
    }
    case 'entityImage': {
      const entityId = String(node.attrs?.entityId ?? '');
      const ent = ctx.entities.get(entityId);
      if (!ent?.portraitFile) return '';
      const rawSize = String(node.attrs?.size ?? 'medium');
      const widthFrac = rawSize === 'small' ? '0.32' : rawSize === 'full' ? '0.85' : '0.55';
      const showCaption = node.attrs?.showCaption !== false && node.attrs?.showCaption !== 'false';
      const rawCap = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      const captionText = rawCap || ent.name;
      const capLine =
        showCaption && captionText
          ? `\n\\par\\smallskip{\\small\\itshape ${escapeLatexSingleLine(captionText)}}`
          : '';
      return `\\begin{center}\n\\includegraphics[width=${widthFrac}\\textwidth,height=0.45\\textheight,keepaspectratio]{${ent.portraitFile}}${capLine}\n\\end{center}`;
    }
    case 'docImage': {
      const filename = typeof node.attrs?.filename === 'string' ? node.attrs.filename.trim() : '';
      if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) return '';
      const rawSize = String(node.attrs?.size ?? 'medium');
      const widthFrac = rawSize === 'small' ? '0.32' : rawSize === 'full' ? '0.85' : '0.55';
      const showCaption = node.attrs?.showCaption !== false && node.attrs?.showCaption !== 'false';
      const captionText = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      const capLine =
        showCaption && captionText
          ? `\n\\par\\smallskip{\\small\\itshape ${escapeLatexSingleLine(captionText)}}`
          : '';
      return `\\begin{center}\n\\includegraphics[width=${widthFrac}\\textwidth,height=0.45\\textheight,keepaspectratio]{${filename}}${capLine}\n\\end{center}`;
    }
    case 'simpleTable': {
      const rawRows = Array.isArray(node.attrs?.rows) ? (node.attrs!.rows as unknown[]) : [];
      const rows: string[][] = rawRows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.map((c) => (typeof c === 'string' ? c : String(c ?? ''))));
      if (rows.length === 0) return '';
      const colCount = Math.max(1, ...rows.map((r) => r.length));
      const colSpecAtom = colCount <= 3 ? 'l' : `p{${(0.84 / colCount).toFixed(2)}\\textwidth}`;
      const colSpec = `|${Array(colCount).fill(colSpecAtom).join('|')}|`;
      const hasHeader = node.attrs?.hasHeader !== false && node.attrs?.hasHeader !== 'false';
      const formattedRows = rows.map((row, idx) => {
        const padded = Array.from({ length: colCount }, (_, cIdx) => {
          const escaped = escapeLatexSingleLine(row[cIdx] ?? '');
          return idx === 0 && hasHeader ? `\\textbf{${escaped}}` : escaped;
        });
        return `${padded.join(' & ')} \\\\ \\hline`;
      });
      const caption = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      const capLine = caption
        ? `\n\\par\\smallskip{\\small\\itshape ${escapeLatexSingleLine(caption)}}`
        : '';
      return `\\begin{center}\n\\begin{tabular}{${colSpec}}\n\\hline\n${formattedRows.join('\n')}\n\\end{tabular}${capLine}\n\\end{center}`;
    }
    case 'blockRef': {
      const blockId = String(node.attrs?.blockId ?? '');
      const blk = ctx.blocks.get(blockId);
      if (!blk) return `\\textit{[Missing Reusable Block]}`;
      if (ctx.visited.has(blockId)) return `\\textit{[Circular Block Reference]}`;
      const nextVisited = new Set(ctx.visited);
      nextVisited.add(blockId);
      return serializeTipTapToLatex(blk.doc, { ...ctx, visited: nextVisited });
    }
    case 'footnoteRef': {
      const footnoteId = String(node.attrs?.footnoteId ?? '');
      const fn = ctx.footnotes.get(footnoteId);
      if (!fn) return '';
      const rawBody = serializeTipTapToLatex(fn.doc, { ...ctx, dropCapNextPara: undefined }).trim();
      if (!rawBody) return '';
      const bodyTex = rawBody.replace(/\n{2,}/g, '\\par ');
      return `\\footnote{${bodyTex}}`;
    }
    default:
      return serializeChildren('');
  }
}

export function serializeProjectToLatex(
  project: ProjectMeta,
  docs: Map<string, DocumentData>,
  entities: Entity[],
  blocks: ContentBlock[],
  template: TemplateDetail,
  options: LatexOptions = {},
  footnotes: Footnote[] = []
): string {
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const footnoteMap = new Map(footnotes.map((f) => [f.id, f]));
  const isBook = template.topLevelHeading === 'chapter';
  const design = normalizeBookDesign(template.design);
  const pagination = resolveBookPagination(project, template);
  const bookTitle = resolveBookTitle(project);
  const dateText = options.date ?? new Date().toISOString().slice(0, 10);

  const wantsIndex = projectNeedsIndex(project, entities, options.includeIndex);
  const wantsToc = projectNeedsToc(project, options.includeToc);
  const explicitCast = findSpecialNodeInZones(project, 'cast-list');
  const explicitGlossary = findSpecialNodeInZones(project, 'glossary');
  const explicitIndex = findSpecialNodeInZones(project, 'index');

  const meta = project.settings.bookMeta;
  const safeTitleTex = escapeLatexSingleLine(bookTitle) || 'Untitled';
  const safeAuthorTex = escapeLatexSingleLine(project.author || 'Anonymous') || 'Anonymous';
  const safeDateTex = escapeLatexSingleLine(dateText);
  const safeSubtitleTex = meta?.subtitle ? escapeLatexSingleLine(meta.subtitle) : '';
  const safePublisherTex = meta?.publisher ? escapeLatexSingleLine(meta.publisher) : '';
  const safeEditionTex = meta?.edition ? escapeLatexSingleLine(meta.edition) : '';
  const safeIsbnTex = meta?.isbn ? escapeLatexSingleLine(meta.isbn) : '';
  const tp = design.titlePage;
  const titleAlignCmd = tp.style === 'modern-left' || tp.style === 'editorial-rule' ? '\\raggedright' : '\\centering';
  const tSize = Math.max(16, tp.titleSizePt || 26);
  const sSize = Math.max(11, tp.subtitleSizePt || 13);
  const renderedTitleTex = tp.uppercaseTitle ? `\\MakeUppercase{${safeTitleTex}}` : safeTitleTex;
  const imageTex = meta?.titleImageFile
    ? `\\vspace{10mm}\n{\\includegraphics[width=0.38\\textwidth,height=0.28\\textheight,keepaspectratio]{${meta.titleImageFile}}}\n`
    : '';
  const ruleTex = tp.showRule
    ? `\\vspace{4mm}\n{\\color{trithAccent}\\rule{${tp.style === 'classic-centered' || tp.style === 'framed' ? '0.45\\textwidth' : '0.32\\textwidth'}}{0.9pt}}\n`
    : '';
  const ornTex = tp.ornament?.trim()
    ? `\\vspace{5mm}\n{\\color{trithAccent}\\large ${escapeLatexSingleLine(tp.ornament)}}\n`
    : '';

  const innerTitleBody = [
    '\\vspace*{16mm}',
    tp.style === 'editorial-rule' ? '{\\color{trithAccent}\\rule{\\textwidth}{1.6pt}}\\par\\vspace{8mm}' : '',
    `{\\trithHeadingFont\\fontsize{${tSize}pt}{${(tSize * 1.15).toFixed(1)}pt}\\selectfont\\bfseries\\color{trithHead}${renderedTitleTex}}\\par`,
    safeSubtitleTex
      ? `\\vspace{5mm}\n{\\trithHeadingFont\\fontsize{${sSize}pt}{${(sSize * 1.25).toFixed(1)}pt}\\selectfont\\itshape\\color{trithText}${safeSubtitleTex}}\\par`
      : '',
    ruleTex,
    ornTex,
    imageTex,
    '\\vfill',
    safeAuthorTex ? `{\\large\\color{trithHead}${safeAuthorTex}}\\par` : '',
    safeEditionTex || safePublisherTex || safeDateTex
      ? `\\vspace{5mm}\n{\\small\\color{trithText}${[safePublisherTex, safeEditionTex, safeDateTex].filter(Boolean).join(' · ')}}\\par`
      : '',
    '\\vspace*{10mm}',
  ]
    .filter(Boolean)
    .join('\n');

  // Never use \begin{titlepage} because standard LaTeX resets page counter to 1 after it.
  const titlePageTex =
    tp.style === 'framed'
      ? `\\thispagestyle{empty}\n\\begingroup\n${titleAlignCmd}\n\\noindent\\fbox{\\parbox[c][0.88\\textheight][c]{0.92\\textwidth}{\\centering\n${innerTitleBody}\n}}\n\\endgroup`
      : `\\thispagestyle{empty}\n\\begingroup\n${titleAlignCmd}\n${innerTitleBody}\n\\endgroup`;

  const buildDefaultCopyrightLines = () =>
    [
      meta?.copyrightText?.trim()
        ? escapeLatexSingleLine(meta.copyrightText)
        : `Copyright \\copyright\\ ${safeDateTex.slice(0, 4) || '2026'} ${safeAuthorTex}`,
      safePublisherTex ? `Published by ${safePublisherTex}` : '',
      safeEditionTex ? safeEditionTex : '',
      safeIsbnTex ? `ISBN: ${safeIsbnTex}` : '',
    ].filter(Boolean);

  const legacyCopyrightPageTex = meta?.includeCopyrightPage
    ? `\\clearpage\n\\thispagestyle{empty}\n\\vspace*{\\fill}\n{\\small\\noindent ${buildDefaultCopyrightLines().join('\\\\[4pt]\n')}}`
    : '';

  const selectForSection = (list: Entity[]): Entity[] => {
    const flagged = list.filter((e) => e.includeInCastList);
    return flagged.length > 0 ? flagged : list;
  };

  const renderEntityListTex = (heading: string, list: Entity[]): string => {
    const headingCmd = isBook ? `\\trithOpenAny\n\\chapter*{${heading}}` : `\\section*{${heading}}`;
    const tocCmd = isBook
      ? `\\addcontentsline{toc}{chapter}{${heading}}`
      : `\\addcontentsline{toc}{section}{${heading}}`;
    const items = list.map((ent) => {
      const name = escapeLatexSingleLine(ent.name);
      const metaBits: string[] = [];
      if (ent.kind !== 'character') metaBits.push(ent.kind);
      const aka = [
        ...(ent.variants ?? []).map((v) => v.value.trim()).filter(Boolean),
        ...(ent.aliases ?? []).map((a) => a.trim()).filter(Boolean),
      ].filter((v) => v.toLowerCase() !== ent.name.toLowerCase());
      if (aka.length > 0) {
        metaBits.push(`also: ${aka.join(', ')}`);
      }
      const header = `\\item[{\\textbf{${name}}}]`;
      const metaPrefix = metaBits.length > 0 ? `(\\textit{${escapeLatexSingleLine(metaBits.join(' · '))}})` : '';
      const desc = escapeLatexSingleLine(ent.shortDescription || ent.notes || '');
      const attrsText = (ent.attributes ?? [])
        .filter((a) => a.key.trim() && a.value.trim())
        .map((a) => `\\textit{${escapeLatexSingleLine(a.key)}:} ${escapeLatexSingleLine(a.value)}`)
        .join('; ');
      const bodyParts = [metaPrefix, desc, attrsText].filter(Boolean);
      return bodyParts.length > 0 ? `${header} ${bodyParts.join(' — ')}` : header;
    });
    return `${headingCmd}\n${tocCmd}\n\\begin{description}\n${items.join('\n')}\n\\end{description}`;
  };

  const serializeNodeBody = (nodeId: string, baseDepth: number, stripHeadings = false, dropCap?: { active: boolean }): string => {
    const docData = docs.get(nodeId);
    if (!docData) return '';
    const docToSerialize = stripHeadings ? stripHeadingsFromTipTap(docData.doc) : docData.doc;
    return serializeTipTapToLatex(docToSerialize, {
      entities: entityMap,
      blocks: blockMap,
      footnotes: footnoteMap,
      visited: new Set(),
      topLevel: template.topLevelHeading,
      baseDepth,
      includeIndex: wantsIndex,
      dropCapNextPara: dropCap,
    }).trim();
  };

  const emitPageStart = (rule: PageStartRule, isFirstPageOfDoc: boolean): string => {
    if (isFirstPageOfDoc) {
      if (rule === 'even') return '\\hbox{}\\thispagestyle{empty}\\clearpage';
      return '';
    }
    if (rule === 'odd') return '\\trithClearOddPage';
    if (rule === 'even') return '\\trithClearEvenPage';
    return '\\clearpage';
  };

  const renderSpecialNodeTex = (node: BinderNode, isFirstPageOfDoc: boolean, isFront: boolean): string => {
    const kind: SpecialPageKind = node.specialKind ?? (isFront ? 'custom' : 'afterword');
    const defaultStart: PageStartRule =
      kind === 'half-title' || kind === 'title-page' || kind === 'minor-title' || kind === 'toc'
        ? 'odd'
        : 'next';
    const effectiveStart: PageStartRule =
      node.pageStart && node.pageStart !== 'auto'
        ? node.pageStart
        : node.pageBreakBefore
        ? 'next'
        : defaultStart;

    const startTex = emitPageStart(effectiveStart, isFirstPageOfDoc);
    const body = serializeNodeBody(node.id, 1);

    switch (kind) {
      case 'blank-page':
        return isFirstPageOfDoc ? '\\hbox{}\\thispagestyle{empty}\\clearpage' : '\\trithBlankPage';
      case 'title-page':
        return [startTex, titlePageTex].filter(Boolean).join('\n');
      case 'half-title': {
        const content =
          body ||
          `{\\trithHeadingFont\\fontsize{${Math.max(14, Math.round(tSize * 0.72))}pt}{${Math.round(
            tSize * 0.9
          )}pt}\\selectfont\\color{trithHead}${safeTitleTex}}`;
        return [startTex, '\\thispagestyle{empty}', '\\vspace*{0.28\\textheight}', `\\begin{center}\n${content}\n\\end{center}`]
          .filter(Boolean)
          .join('\n');
      }
      case 'minor-title': {
        const content =
          body ||
          [
            `{\\trithHeadingFont\\fontsize{${Math.max(13, Math.round(tSize * 0.65))}pt}{${Math.round(
              tSize * 0.85
            )}pt}\\selectfont\\color{trithHead}${safeTitleTex}}`,
            safeSubtitleTex ? `\\par\\vspace{3mm}{\\itshape\\small ${safeSubtitleTex}}` : '',
          ]
            .filter(Boolean)
            .join('\n');
        return [startTex, '\\thispagestyle{empty}', '\\vspace*{0.24\\textheight}', `\\begin{center}\n${content}\n\\end{center}`]
          .filter(Boolean)
          .join('\n');
      }
      case 'synopsis': {
        const content = body || `{\\itshape ${escapeLatexSingleLine(node.title)}}`;
        return [startTex, '\\thispagestyle{empty}', '\\vspace*{0.14\\textheight}', content]
          .filter(Boolean)
          .join('\n');
      }
      case 'copyright': {
        const content = body || buildDefaultCopyrightLines().join('\\\\[4pt]\n');
        return [
          startTex,
          '\\thispagestyle{empty}',
          '\\vspace*{\\fill}',
          `{\\small\\noindent ${content}}`,
        ]
          .filter(Boolean)
          .join('\n');
      }
      case 'dedication': {
        const content = body || escapeLatexSingleLine(node.title);
        return [
          startTex,
          '\\thispagestyle{empty}',
          '\\vspace*{0.28\\textheight}',
          `\\begin{flushright}\\itshape\n${content}\n\\end{flushright}`,
        ]
          .filter(Boolean)
          .join('\n');
      }
      case 'epigraph': {
        const content = body || escapeLatexSingleLine(node.title);
        return [
          startTex,
          '\\thispagestyle{empty}',
          '\\vspace*{0.25\\textheight}',
          `\\begin{quote}\\itshape\n${content}\n\\end{quote}`,
        ]
          .filter(Boolean)
          .join('\n');
      }
      case 'toc': {
        return [
          startTex,
          isBook ? '\\trithOpenAny' : '',
          '\\tableofcontents',
          isFront ? '' : pagination.chapterStartOn === 'odd' && isBook ? '\\trithOpenRight' : '',
        ]
          .filter(Boolean)
          .join('\n');
      }
      case 'cast-list': {
        const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
        if (chars.length === 0) return '';
        return [startTex, renderEntityListTex(node.title.trim() || 'Cast of Characters', chars)]
          .filter(Boolean)
          .join('\n');
      }
      case 'glossary': {
        const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        if (nonChars.length === 0) return '';
        return [startTex, renderEntityListTex(node.title.trim() || 'Glossary', nonChars)]
          .filter(Boolean)
          .join('\n');
      }
      case 'index': {
        if (!wantsIndex) return '';
        return [startTex, '\\printindex'].filter(Boolean).join('\n');
      }
      case 'colophon': {
        const content = body || buildDefaultCopyrightLines().join('\\\\[4pt]\n');
        return [startTex, '\\vspace*{\\fill}', `{\\small\\noindent ${content}}`]
          .filter(Boolean)
          .join('\n');
      }
      case 'foreword':
      case 'afterword':
      case 'custom':
      default: {
        const safeT = escapeLatexSingleLine(node.title);
        const headingTex = safeT
          ? isBook
            ? `\\trithOpenAny\n\\chapter*{${safeT}}\n\\addcontentsline{toc}{chapter}{${safeT}}`
            : `\\section*{${safeT}}\n\\addcontentsline{toc}{section}{${safeT}}`
          : '';
        return [startTex, headingTex, body].filter(Boolean).join('\n\n');
      }
    }
  };

  // --- Front Matter ---
  const frontChunks: string[] = [];
  if (pagination.numberingMode === 'roman-front') {
    frontChunks.push('\\pagenumbering{roman}\n\\pagestyle{plain}');
  } else {
    frontChunks.push('\\pagenumbering{arabic}\n\\trithHideFrontNumbers');
  }

  let hasEmittedFrontPage = false;
  if (hasExplicitFrontMatter(project)) {
    const walkFront = (nodes: BinderNode[]) => {
      for (const node of nodes) {
        if (!node.includeInCompile) continue;
        if (node.type === 'doc') {
          const tex = renderSpecialNodeTex(node, !hasEmittedFrontPage, true);
          if (tex.trim()) {
            frontChunks.push(tex);
            hasEmittedFrontPage = true;
          }
        }
        if (node.children?.length) walkFront(node.children);
      }
    };
    walkFront(project.frontMatter ?? []);
  } else {
    frontChunks.push(titlePageTex);
    hasEmittedFrontPage = true;
    if (legacyCopyrightPageTex) {
      frontChunks.push(legacyCopyrightPageTex);
    }
    if (wantsToc) {
      frontChunks.push(
        isBook ? '\\clearpage\n\\trithOpenAny\n\\tableofcontents' : '\\clearpage\n\\tableofcontents'
      );
    }
  }

  // --- Transition from Front Matter to Manuscript Body ---
  const transitionLines: string[] = [];
  transitionLines.push(pagination.bodyStartOn === 'odd' ? '\\trithClearOddPage' : '\\clearpage');
  if (pagination.numberingMode === 'continuous-hidden') {
    transitionLines.push('\\trithRestoreBodyNumbers');
  } else if (pagination.numberingMode === 'restart-hidden') {
    transitionLines.push('\\trithRestoreBodyNumbers');
    transitionLines.push('\\pagenumbering{arabic}');
  } else {
    transitionLines.push('\\pagenumbering{arabic}');
    transitionLines.push('\\pagestyle{fancy}');
  }
  if (isBook) {
    transitionLines.push(pagination.chapterStartOn === 'odd' ? '\\trithOpenRight' : '\\trithOpenAny');
  }
  if (template.typography.textAlign === 'left') {
    transitionLines.push('\\RaggedRight');
  }

  // --- Manuscript Body ---
  const bodyChunks: string[] = [];
  let hasEmittedBodyContent = false;
  const dropCapState = { active: false };

  const resolveEffectiveNodeStart = (node: BinderNode, role: string): PageStartRule => {
    if (node.pageStart && node.pageStart !== 'auto') return node.pageStart;
    if (node.pageBreakBefore) return 'next';
    if (role === 'chapter') return pagination.chapterStartOn;
    if (role === 'part') return pagination.partStartOn;
    return 'auto';
  };

  const walkBody = (nodes: BinderNode[], depth: number) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;

      if (node.specialKind === 'blank-page') {
        bodyChunks.push('\\trithBlankPage');
        hasEmittedBodyContent = true;
        continue;
      }

      const role = resolveNodeRole(node, depth, template);
      const safeTitle = escapeLatexSingleLine(node.title);
      const effStart = resolveEffectiveNodeStart(node, role);

      switch (role) {
        case 'part': {
          if (isBook) {
            const startCmd = emitPageStart(effStart === 'auto' ? pagination.partStartOn : effStart, false);
            bodyChunks.push(
              [startCmd, '\\trithOpenAny', `\\part{${safeTitle || 'Part'}}`, pagination.chapterStartOn === 'odd' ? '\\trithOpenRight' : '']
                .filter(Boolean)
                .join('\n')
            );
          } else {
            const startCmd = emitPageStart(effStart === 'auto' ? 'next' : effStart, false);
            bodyChunks.push(
              `${startCmd}\n\\section*{${safeTitle || 'Part'}}\n\\addcontentsline{toc}{section}{${safeTitle || 'Part'}}`
            );
          }
          hasEmittedBodyContent = true;
          dropCapState.active = false;
          break;
        }
        case 'chapter': {
          if (isBook) {
            const startCmd = emitPageStart(effStart === 'auto' ? pagination.chapterStartOn : effStart, false);
            bodyChunks.push(
              [startCmd, '\\trithOpenAny', `\\chapter{${safeTitle || 'Untitled'}}`, pagination.chapterStartOn === 'odd' ? '\\trithOpenRight' : '']
                .filter(Boolean)
                .join('\n')
            );
          } else {
            const startCmd = effStart !== 'auto' && hasEmittedBodyContent ? emitPageStart(effStart, false) : '';
            bodyChunks.push([startCmd, `\\section{${safeTitle || 'Untitled'}}`].filter(Boolean).join('\n'));
          }
          hasEmittedBodyContent = true;
          dropCapState.active = isBook && design.chapterOpener.dropCap;
          break;
        }
        case 'section': {
          if (effStart !== 'auto' && hasEmittedBodyContent) {
            bodyChunks.push(emitPageStart(effStart, false));
          }
          const cmd = headingCommand(template.topLevelHeading, Math.max(1, depth));
          bodyChunks.push(`\\${cmd}{${safeTitle || 'Untitled'}}`);
          hasEmittedBodyContent = true;
          break;
        }
        case 'frontmatter': {
          const startCmd =
            effStart !== 'auto'
              ? emitPageStart(effStart, false)
              : hasEmittedBodyContent
              ? '\\clearpage'
              : '';
          if (startCmd) bodyChunks.push(startCmd);
          if (safeTitle) {
            bodyChunks.push(isBook ? `\\trithOpenAny\n\\chapter*{${safeTitle}}` : `\\section*{${safeTitle}}`);
          }
          bodyChunks.push('\\thispagestyle{plain}');
          hasEmittedBodyContent = true;
          dropCapState.active = false;
          break;
        }
        case 'continuation': {
          if (effStart !== 'auto' && hasEmittedBodyContent) {
            bodyChunks.push(emitPageStart(effStart, false));
          } else if (hasEmittedBodyContent) {
            const sep = resolveContinuationSeparator(node, template);
            if (sep === 'blank-line') {
              bodyChunks.push('\\medskip');
            } else if (sep === 'ornament') {
              const ornament = escapeLatexSingleLine(template.chapters.continuationOrnament || '* * *') || '* * *';
              bodyChunks.push(`\\begin{center}\\medskip {\\color{trithAccent}${ornament}} \\medskip\\end{center}`);
            }
          }
          break;
        }
      }

      const docBody = serializeNodeBody(
        node.id,
        role === 'part' || role === 'chapter'
          ? depth + 1
          : role === 'continuation'
          ? Math.max(1, depth)
          : depth + 1,
        role === 'continuation' && template.chapters.stripContinuationHeadings !== false,
        dropCapState
      );
      if (docBody) {
        bodyChunks.push(docBody);
        hasEmittedBodyContent = true;
      }

      if (node.children && node.children.length > 0) {
        walkBody(node.children, depth + 1);
      }
    }
  };

  walkBody(project.binder, 0);

  // --- Back Matter ---
  const walkBack = (nodes: BinderNode[]) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;
      if (node.type === 'doc') {
        const tex = renderSpecialNodeTex(node, false, false);
        if (tex.trim()) bodyChunks.push(tex);
      }
      if (node.children?.length) walkBack(node.children);
    }
  };
  walkBack(project.backMatter ?? []);

  // Legacy auto back-matter sections (only if not explicitly placed in front/back matter)
  if (options.includeCastList && !explicitCast) {
    const chars = selectForSection(entities.filter((e) => e.kind === 'character'));
    if (chars.length > 0) {
      bodyChunks.push(`\\clearpage\n${renderEntityListTex('Cast of Characters', chars)}\n\\thispagestyle{plain}`);
    }
  }

  if (options.includeGlossary && !explicitGlossary) {
    const nonChars = selectForSection(entities.filter((e) => e.kind !== 'character')).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    if (nonChars.length > 0) {
      bodyChunks.push(`\\clearpage\n${renderEntityListTex('Glossary', nonChars)}\n\\thispagestyle{plain}`);
    }
  }

  if (wantsIndex && !explicitIndex) {
    bodyChunks.push('\\clearpage\n\\printindex');
  }

  let result = template.mainTex;
  if (wantsIndex && !result.includes('\\makeindex')) {
    if (result.includes('\\begin{document}')) {
      result = result.replace('\\begin{document}', '\\usepackage{makeidx}\n\\makeindex\n\n\\begin{document}');
    }
  }
  result = result.replaceAll('%%TRITHEMIUS_TITLE%%', safeTitleTex);
  result = result.replaceAll('%%TRITHEMIUS_AUTHOR%%', safeAuthorTex);
  result = result.replaceAll('%%TRITHEMIUS_DATE%%', safeDateTex);
  result = result.replaceAll('%%TRITHEMIUS_FRONTMATTER%%', frontChunks.join('\n\n'));
  result = result.replaceAll('%%TRITHEMIUS_BODY_TRANSITION%%', transitionLines.join('\n'));
  result = result.replaceAll('%%TRITHEMIUS_TITLE_PAGE%%', titlePageTex);
  result = result.replaceAll('%%TRITHEMIUS_COPYRIGHT_PAGE%%', legacyCopyrightPageTex);
  result = result.replaceAll('%%TRITHEMIUS_BODY%%', bodyChunks.join('\n\n'));
  if (result.includes('\\includegraphics') && !result.includes('graphicx') && result.includes('\\begin{document}')) {
    result = result.replace('\\begin{document}', '\\usepackage{graphicx}\n\\begin{document}');
  }
  if (result.includes('\\footnote{') && result.includes('\\begin{document}')) {
    const fnRule =
      project.settings.footnoteNumbering === 'per-chapter'
        ? '\\makeatletter\\@ifundefined{c@chapter}{}{\\counterwithin{footnote}{chapter}}\\makeatother'
        : '\\makeatletter\\@ifundefined{c@chapter}{}{\\counterwithout{footnote}{chapter}}\\makeatother';
    result = result.replace('\\begin{document}', `${fnRule}\n\\begin{document}`);
  }
  return result;
}
