import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  ProjectMeta,
  TemplateDetail,
  TipTapMark,
  TipTapNode,
} from '../types.js';
import {
  resolveContinuationSeparator,
  resolveNodeRole,
  stripHeadingsFromTipTap,
} from './sectionRoles.js';

export interface LatexOptions {
  includeToc?: boolean;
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
  visited: Set<string>;
  topLevel: 'chapter' | 'section';
  baseDepth: number;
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
    case 'paragraph':
      return serializeInlineToLatex(node.content, ctx, { allowLineBreaks: true });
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
      const cleanText = (node.text ?? '').replace(/\r?\n+/g, ' ');
      return wrapMarks(escapeLatex(cleanText), node.marks);
    }
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const ent = ctx.entities.get(entityId);
      const name = ent?.name ?? String(node.attrs?.label ?? '[Unknown Entity]');
      return escapeLatexSingleLine(name);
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
  options: LatexOptions = {}
): string {
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const chunks: string[] = [];

  if (options.includeToc) {
    chunks.push('\\tableofcontents\n\\clearpage');
  }

  const isBook = template.topLevelHeading === 'chapter';
  let hasEmittedContent = false;

  const walk = (nodes: BinderNode[], depth: number) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;

      const role = resolveNodeRole(node, depth, template);
      const safeTitle = escapeLatexSingleLine(node.title);

      if (node.pageBreakBefore && hasEmittedContent && !(isBook && (role === 'chapter' || role === 'part'))) {
        chunks.push('\\clearpage');
      }

      switch (role) {
        case 'part':
          chunks.push(
            isBook
              ? `\\part{${safeTitle || 'Part'}}`
              : `\\clearpage\n\\section*{${safeTitle || 'Part'}}\n\\addcontentsline{toc}{section}{${safeTitle || 'Part'}}`
          );
          hasEmittedContent = true;
          break;
        case 'chapter':
          chunks.push(
            isBook
              ? `\\chapter{${safeTitle || 'Untitled'}}`
              : `\\section{${safeTitle || 'Untitled'}}`
          );
          hasEmittedContent = true;
          break;
        case 'section': {
          const cmd = headingCommand(template.topLevelHeading, Math.max(1, depth));
          chunks.push(`\\${cmd}{${safeTitle || 'Untitled'}}`);
          hasEmittedContent = true;
          break;
        }
        case 'frontmatter': {
          if (hasEmittedContent && !node.pageBreakBefore) {
            chunks.push('\\clearpage');
          }
          if (safeTitle) {
            chunks.push(isBook ? `\\chapter*{${safeTitle}}` : `\\section*{${safeTitle}}`);
          }
          chunks.push('\\thispagestyle{plain}');
          hasEmittedContent = true;
          break;
        }
        case 'continuation': {
          if (hasEmittedContent && !node.pageBreakBefore) {
            const sep = resolveContinuationSeparator(node, template);
            if (sep === 'blank-line') {
              chunks.push('\\medskip');
            } else if (sep === 'ornament') {
              const ornament = escapeLatexSingleLine(template.chapters.continuationOrnament || '* * *') || '* * *';
              chunks.push(`\\begin{center}\\medskip ${ornament} \\medskip\\end{center}`);
            }
          }
          break;
        }
      }

      const docData = docs.get(node.id);
      if (docData) {
        const docToSerialize =
          role === 'continuation' && template.chapters.stripContinuationHeadings !== false
            ? stripHeadingsFromTipTap(docData.doc)
            : docData.doc;

        const baseDepth =
          role === 'part' || role === 'chapter'
            ? depth + 1
            : role === 'continuation'
            ? Math.max(1, depth)
            : depth + 1;

        const body = serializeTipTapToLatex(docToSerialize, {
          entities: entityMap,
          blocks: blockMap,
          visited: new Set(),
          topLevel: template.topLevelHeading,
          baseDepth,
        });
        if (body.trim()) {
          chunks.push(body);
          hasEmittedContent = true;
        }
      }

      if (node.children && node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  };

  walk(project.binder, 0);

  const dateText = options.date ?? new Date().toISOString().slice(0, 10);
  const bodyTex = chunks.join('\n\n');

  let result = template.mainTex;
  result = result.replaceAll('%%TRITHEMIUS_TITLE%%', escapeLatexSingleLine(project.title) || 'Untitled');
  result = result.replaceAll('%%TRITHEMIUS_AUTHOR%%', escapeLatexSingleLine(project.author || 'Anonymous') || 'Anonymous');
  result = result.replaceAll('%%TRITHEMIUS_DATE%%', escapeLatexSingleLine(dateText));
  result = result.replaceAll('%%TRITHEMIUS_BODY%%', bodyTex);
  return result;
}
