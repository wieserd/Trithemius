import { parse as parseHtml, HTMLElement, Node as HtmlNode, NodeType as HtmlNodeType } from 'node-html-parser';
import { ContentBlock, Entity, TipTapMark, TipTapNode } from '../types.js';
import { resolveEntityLabel } from './entityHelpers.js';

export interface ResolveContext {
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  visited?: Set<string>;
}

export function emptyDoc(initialText = ''): TipTapNode {
  if (!initialText.trim()) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }
  const paragraphs = initialText
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    type: 'doc',
    content: paragraphs.length
      ? paragraphs.map((p) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: p }],
        }))
      : [{ type: 'paragraph' }],
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (/^(https?:|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return '#';
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function convertInlineNodes(nodes: HtmlNode[], marks: TipTapMark[] = []): TipTapNode[] {
  const out: TipTapNode[] = [];

  for (const node of nodes) {
    if (node.nodeType === HtmlNodeType.TEXT_NODE) {
      const txt = decodeHtmlEntities(node.rawText);
      if (txt.length > 0) {
        const textNode: TipTapNode = { type: 'text', text: txt };
        if (marks.length > 0) {
          textNode.marks = marks.map((m) => ({ ...m }));
        }
        out.push(textNode);
      }
      continue;
    }

    if (node.nodeType !== HtmlNodeType.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName?.toLowerCase() ?? '';

    const entityId = el.getAttribute('data-entity-id');
    if (entityId) {
      const variantId = el.getAttribute('data-variant-id');
      out.push({
        type: 'entityRef',
        attrs: {
          entityId,
          label: el.getAttribute('data-label') ?? el.text.trim(),
          ...(variantId ? { variantId } : {}),
        },
      });
      continue;
    }

    if (tag === 'br') {
      out.push({ type: 'hardBreak' });
      continue;
    }

    let nextMarks = marks;
    if (tag === 'strong' || tag === 'b') {
      nextMarks = [...marks, { type: 'bold' }];
    } else if (tag === 'em' || tag === 'i') {
      nextMarks = [...marks, { type: 'italic' }];
    } else if (tag === 'u') {
      nextMarks = [...marks, { type: 'underline' }];
    } else if (tag === 's' || tag === 'del' || tag === 'strike') {
      nextMarks = [...marks, { type: 'strike' }];
    } else if (tag === 'code') {
      nextMarks = [...marks, { type: 'code' }];
    } else if (tag === 'a') {
      const href = el.getAttribute('href');
      if (href) {
        nextMarks = [...marks, { type: 'link', attrs: { href } }];
      }
    } else if (tag === 'span') {
      const style = (el.getAttribute('style') ?? '').toLowerCase();
      const extra: TipTapMark[] = [];
      if (/font-weight\s*:\s*(bold|[6-9]00)/.test(style)) extra.push({ type: 'bold' });
      if (/font-style\s*:\s*italic/.test(style)) extra.push({ type: 'italic' });
      if (/text-decoration[^;]*underline/.test(style)) extra.push({ type: 'underline' });
      if (extra.length > 0) nextMarks = [...marks, ...extra];
    }

    out.push(...convertInlineNodes(el.childNodes, nextMarks));
  }

  return out;
}

function convertBlockNodes(nodes: HtmlNode[]): TipTapNode[] {
  const blocks: TipTapNode[] = [];
  let pendingInline: HtmlNode[] = [];

  const flushInline = () => {
    if (pendingInline.length === 0) return;
    const inlineContent = convertInlineNodes(pendingInline);
    pendingInline = [];
    const hasMeaningful = inlineContent.some(
      (n) => n.type !== 'text' || (n.text && n.text.trim().length > 0)
    );
    if (hasMeaningful) {
      blocks.push({ type: 'paragraph', content: inlineContent });
    }
  };

  for (const node of nodes) {
    if (node.nodeType === HtmlNodeType.TEXT_NODE) {
      if (node.rawText.trim().length > 0) {
        pendingInline.push(node);
      }
      continue;
    }

    if (node.nodeType !== HtmlNodeType.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName?.toLowerCase() ?? '';

    if (tag === 'head' || tag === 'style' || tag === 'script' || tag === 'meta' || tag === 'title') {
      continue;
    }

    const blockId = el.getAttribute('data-block-id');
    if (blockId) {
      flushInline();
      blocks.push({
        type: 'blockRef',
        attrs: { blockId },
      });
      continue;
    }

    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
      flushInline();
      const level = Math.min(3, Math.max(1, Number(tag.slice(1))));
      const content = convertInlineNodes(el.childNodes);
      blocks.push({
        type: 'heading',
        attrs: { level },
        ...(content.length ? { content } : {}),
      });
      continue;
    }

    if (tag === 'p') {
      flushInline();
      const content = convertInlineNodes(el.childNodes);
      // Skip purely empty spacer paragraphs unless document would be empty
      const hasText = content.some((n) => n.type !== 'text' || (n.text && n.text.trim().length > 0));
      if (hasText) {
        blocks.push({ type: 'paragraph', content });
      }
      continue;
    }

    if (tag === 'blockquote') {
      flushInline();
      const inner = convertBlockNodes(el.childNodes);
      blocks.push({
        type: 'blockquote',
        content: inner.length ? inner : [{ type: 'paragraph' }],
      });
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      flushInline();
      const items: TipTapNode[] = [];
      for (const child of el.childNodes) {
        if (child.nodeType === HtmlNodeType.ELEMENT_NODE && (child as HTMLElement).tagName?.toLowerCase() === 'li') {
          const li = child as HTMLElement;
          const liBlocks = convertBlockNodes(li.childNodes);
          items.push({
            type: 'listItem',
            content: liBlocks.length ? liBlocks : [{ type: 'paragraph' }],
          });
        }
      }
      if (items.length > 0) {
        blocks.push({
          type: tag === 'ul' ? 'bulletList' : 'orderedList',
          content: items,
        });
      }
      continue;
    }

    if (tag === 'pre') {
      flushInline();
      const text = decodeHtmlEntities(el.text);
      blocks.push({
        type: 'codeBlock',
        content: text ? [{ type: 'text', text }] : [],
      });
      continue;
    }

    if (tag === 'hr') {
      flushInline();
      blocks.push({ type: 'horizontalRule' });
      continue;
    }

    if (['div', 'section', 'article', 'main', 'body', 'html', 'table', 'tbody', 'tr', 'td', 'th'].includes(tag)) {
      flushInline();
      blocks.push(...convertBlockNodes(el.childNodes));
      continue;
    }

    // Inline element at block level
    pendingInline.push(el);
  }

  flushInline();
  return blocks;
}

export function htmlToTipTap(html: string): TipTapNode {
  const root = parseHtml(html);
  const body = root.querySelector('body') ?? root;
  const content = convertBlockNodes(body.childNodes);
  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  };
}

function renderMarks(text: string, marks?: TipTapMark[]): string {
  let out = escapeHtml(text);
  if (!marks || marks.length === 0) return out;
  for (const mark of marks) {
    switch (mark.type) {
      case 'bold':
        out = `<strong>${out}</strong>`;
        break;
      case 'italic':
        out = `<em>${out}</em>`;
        break;
      case 'underline':
        out = `<u>${out}</u>`;
        break;
      case 'strike':
        out = `<s>${out}</s>`;
        break;
      case 'code':
        out = `<code>${out}</code>`;
        break;
      case 'link': {
        const href = sanitizeHref(String(mark.attrs?.href ?? ''));
        out = `<a href="${escapeHtml(href)}">${out}</a>`;
        break;
      }
    }
  }
  return out;
}

export function tipTapToHtml(node: TipTapNode, ctx?: ResolveContext): string {
  const childrenHtml = () => (node.content ?? []).map((c) => tipTapToHtml(c, ctx)).join('');

  switch (node.type) {
    case 'doc':
      return childrenHtml();
    case 'paragraph': {
      const inner = childrenHtml();
      return `<p>${inner || '<br>'}</p>`;
    }
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `<h${level}>${childrenHtml()}</h${level}>`;
    }
    case 'blockquote':
      return `<blockquote>${childrenHtml()}</blockquote>`;
    case 'bulletList':
      return `<ul>${childrenHtml()}</ul>`;
    case 'orderedList':
      return `<ol>${childrenHtml()}</ol>`;
    case 'listItem':
      return `<li>${childrenHtml()}</li>`;
    case 'codeBlock':
      return `<pre><code>${childrenHtml()}</code></pre>`;
    case 'horizontalRule':
      return `<hr>`;
    case 'hardBreak':
      return `<br>`;
    case 'text':
      return renderMarks(node.text ?? '', node.marks);
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const entity = ctx?.entities.get(entityId);
      const label = resolveEntityLabel(entity, node.attrs);
      return escapeHtml(label);
    }
    case 'blockRef': {
      const blockId = String(node.attrs?.blockId ?? '');
      const block = ctx?.blocks.get(blockId);
      if (!block) return `<p><em>[Missing Block]</em></p>`;
      const visited = new Set(ctx?.visited ?? []);
      if (visited.has(blockId)) {
        return `<p><em>[Circular Block Reference]</em></p>`;
      }
      visited.add(blockId);
      return tipTapToHtml(block.doc, ctx ? { ...ctx, visited } : undefined);
    }
    default:
      return childrenHtml();
  }
}

export function tipTapToPlainText(node: TipTapNode, ctx?: ResolveContext): string {
  const joinChildren = (sep = '') =>
    (node.content ?? []).map((c) => tipTapToPlainText(c, ctx)).join(sep);

  switch (node.type) {
    case 'doc':
      return joinChildren('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
      return joinChildren('');
    case 'blockquote':
      return joinChildren('\n');
    case 'bulletList':
    case 'orderedList':
      return joinChildren('\n');
    case 'listItem':
      return joinChildren(' ');
    case 'horizontalRule':
      return '---';
    case 'hardBreak':
      return '\n';
    case 'text':
      return node.text ?? '';
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const entity = ctx?.entities.get(entityId);
      return resolveEntityLabel(entity, node.attrs);
    }
    case 'blockRef': {
      const blockId = String(node.attrs?.blockId ?? '');
      const block = ctx?.blocks.get(blockId);
      if (!block) return '[Missing Block]';
      const visited = new Set(ctx?.visited ?? []);
      if (visited.has(blockId)) return '[Circular Block Reference]';
      visited.add(blockId);
      return tipTapToPlainText(block.doc, ctx ? { ...ctx, visited } : undefined);
    }
    default:
      return joinChildren(' ');
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function collectRefsInDoc(node: TipTapNode): { entityIds: string[]; blockIds: string[] } {
  const entityIds: string[] = [];
  const blockIds: string[] = [];

  const walk = (n: TipTapNode) => {
    if (n.type === 'entityRef' && n.attrs?.entityId) {
      entityIds.push(String(n.attrs.entityId));
    } else if (n.type === 'blockRef' && n.attrs?.blockId) {
      blockIds.push(String(n.attrs.blockId));
    }
    for (const child of n.content ?? []) {
      walk(child);
    }
  };
  walk(node);
  return { entityIds, blockIds };
}

export function extractEntitySnippets(doc: TipTapNode, ctx: ResolveContext): Map<string, string[]> {
  const result = new Map<string, string[]>();

  const pushSnippet = (entityId: string, blockText: string, needle: string) => {
    const clean = blockText.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    let list = result.get(entityId);
    if (!list) {
      list = [];
      result.set(entityId, list);
    }
    if (list.length >= 3) return;

    let snippet = clean;
    if (clean.length > 115) {
      const idx = needle ? clean.toLowerCase().indexOf(needle.toLowerCase()) : -1;
      const center = idx >= 0 ? idx : 0;
      const start = Math.max(0, center - 45);
      const end = Math.min(clean.length, start + 110);
      snippet = `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
    }
    if (!list.includes(snippet)) {
      list.push(snippet);
    }
  };

  const walkBlocks = (node: TipTapNode) => {
    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') {
      const inlineRefs: Array<{ entityId: string; label: string }> = [];
      const scanInline = (n: TipTapNode) => {
        if (n.type === 'entityRef' && n.attrs?.entityId) {
          const eid = String(n.attrs.entityId);
          inlineRefs.push({
            entityId: eid,
            label: resolveEntityLabel(ctx.entities.get(eid), n.attrs),
          });
          return;
        }
        for (const c of n.content ?? []) {
          if (node.type === 'listItem' && (c.type === 'bulletList' || c.type === 'orderedList')) continue;
          scanInline(c);
        }
      };
      scanInline(node);

      if (inlineRefs.length > 0) {
        const blockText = tipTapToPlainText(node, ctx);
        for (const ref of inlineRefs) {
          pushSnippet(ref.entityId, blockText, ref.label);
        }
      }
    }
    for (const child of node.content ?? []) {
      walkBlocks(child);
    }
  };

  walkBlocks(doc);
  return result;
}
