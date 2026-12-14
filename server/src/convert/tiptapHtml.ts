/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { parse as parseHtml, HTMLElement, Node as HtmlNode, NodeType as HtmlNodeType } from 'node-html-parser';
import {
  ContentBlock,
  Entity,
  Footnote,
  FootnoteNumberingMode,
  TipTapMark,
  TipTapNode,
} from '../types.js';
import { resolveEntityLabel } from './entityHelpers.js';

export interface FootnoteCollector {
  mode: FootnoteNumberingMode;
  epubMode?: boolean;
  counter: number;
  chapterEntries: Array<{ id: string; number: number; html: string }>;
}

export interface ResolveContext {
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  footnotes?: Map<string, Footnote>;
  footnoteCollector?: FootnoteCollector;
  visited?: Set<string>;
  entityAssetUrlPrefix?: string;
  bookAssetUrlPrefix?: string;
}

export function flushFootnotesHtml(collector: FootnoteCollector): string {
  if (collector.chapterEntries.length === 0) return '';
  const items = collector.chapterEntries
    .map((entry) =>
      collector.epubMode
        ? `<aside id="fn-${escapeHtml(entry.id)}" epub:type="footnote" role="doc-footnote" class="book-footnote-item"><p><a href="#fnref-${escapeHtml(entry.id)}" class="footnote-backref">${entry.number}.</a> ${entry.html}</p></aside>`
        : `<div class="book-footnote-item"><span class="footnote-num">${entry.number}.</span> ${entry.html}</div>`
    )
    .join('\n');
  collector.chapterEntries = [];
  return collector.epubMode
    ? `<section class="book-footnotes" epub:type="footnotes">\n${items}\n</section>`
    : `<section class="book-footnotes">\n${items}\n</section>`;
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
      const field = el.getAttribute('data-field');
      const variantId = el.getAttribute('data-variant-id');
      const aliasIndexRaw = el.getAttribute('data-alias-index');
      const pronounSlot = el.getAttribute('data-pronoun-slot');
      const attributeKey = el.getAttribute('data-attribute-key');
      const capitalizeRaw = el.getAttribute('data-capitalize');
      const attrs: Record<string, unknown> = {
        entityId,
        label: el.getAttribute('data-label') ?? el.text.trim(),
      };
      if (field) attrs.field = field;
      if (variantId) attrs.variantId = variantId;
      if (aliasIndexRaw !== null && aliasIndexRaw !== '' && !Number.isNaN(Number(aliasIndexRaw))) {
        attrs.aliasIndex = Number(aliasIndexRaw);
      }
      if (pronounSlot) attrs.pronounSlot = pronounSlot;
      if (attributeKey) attrs.attributeKey = attributeKey;
      if (capitalizeRaw === 'true') attrs.capitalize = true;
      out.push({
        type: 'entityRef',
        attrs,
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

    const entityImageId = el.getAttribute('data-entity-image-id');
    if (entityImageId) {
      flushInline();
      const rawSize = el.getAttribute('data-size');
      const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
      const showCaptionAttr = el.getAttribute('data-show-caption');
      const caption = el.getAttribute('data-caption');
      blocks.push({
        type: 'entityImage',
        attrs: {
          entityId: entityImageId,
          size,
          showCaption: showCaptionAttr !== 'false',
          ...(caption !== null ? { caption } : {}),
        },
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
      if (node.marks?.some((m) => m.type === 'revDelete')) return '';
      return renderMarks(node.text ?? '', node.marks);
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const entity = ctx?.entities.get(entityId);
      const label = resolveEntityLabel(entity, node.attrs);
      return escapeHtml(label);
    }
    case 'footnoteRef': {
      const footnoteId = String(node.attrs?.footnoteId ?? '');
      const fn = ctx?.footnotes?.get(footnoteId);
      const collector = ctx?.footnoteCollector;
      if (!fn || !collector) return '';
      collector.counter++;
      const num = collector.counter;
      let bodyHtml = tipTapToHtml(fn.doc, { ...ctx, footnoteCollector: undefined }).trim();
      if (/^<p>[\s\S]*<\/p>$/.test(bodyHtml) && (bodyHtml.match(/<p>/g)?.length ?? 0) === 1) {
        bodyHtml = bodyHtml.slice(3, -4);
      }
      if (!bodyHtml || bodyHtml === '<br>') bodyHtml = '';
      collector.chapterEntries.push({ id: fn.id, number: num, html: bodyHtml });
      if (collector.epubMode) {
        return `<a epub:type="noteref" role="doc-noteref" id="fnref-${escapeHtml(fn.id)}" href="#fn-${escapeHtml(fn.id)}" class="footnote-ref"><sup>${num}</sup></a>`;
      }
      return `<sup class="footnote-ref" id="fnref-${escapeHtml(fn.id)}">${num}</sup>`;
    }
    case 'entityImage': {
      const entityId = String(node.attrs?.entityId ?? '');
      const entity = ctx?.entities.get(entityId);
      if (!entity?.portraitFile) return '';
      const rawSize = String(node.attrs?.size ?? 'medium');
      const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
      const showCaption = node.attrs?.showCaption !== false && node.attrs?.showCaption !== 'false';
      const rawCap = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      const captionText = rawCap || entity.name;
      const prefix = ctx?.entityAssetUrlPrefix ?? '';
      const src = `${prefix}${entity.portraitFile}`;
      return `<figure class="entity-figure size-${size}"><img src="${escapeHtml(src)}" alt="${escapeHtml(captionText)}" />${
        showCaption && captionText ? `<figcaption>${escapeHtml(captionText)}</figcaption>` : ''
      }</figure>`;
    }
    case 'docImage': {
      const filename = typeof node.attrs?.filename === 'string' ? node.attrs.filename.trim() : '';
      if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) return '';
      const rawSize = String(node.attrs?.size ?? 'medium');
      const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
      const showCaption = node.attrs?.showCaption !== false && node.attrs?.showCaption !== 'false';
      const captionText = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      const prefix = ctx?.bookAssetUrlPrefix ?? '';
      const src = `${prefix}${filename}`;
      return `<figure class="entity-figure doc-image-figure size-${size}"><img src="${escapeHtml(src)}" alt="${escapeHtml(
        captionText || 'Image'
      )}" />${
        showCaption && captionText ? `<figcaption>${escapeHtml(captionText)}</figcaption>` : ''
      }</figure>`;
    }
    case 'simpleTable': {
      const rawRows = Array.isArray(node.attrs?.rows) ? (node.attrs!.rows as unknown[]) : [];
      const rows: string[][] = rawRows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.map((c) => (typeof c === 'string' ? c : String(c ?? ''))));
      if (rows.length === 0) return '';
      const colCount = Math.max(1, ...rows.map((r) => r.length));
      const hasHeader = node.attrs?.hasHeader !== false && node.attrs?.hasHeader !== 'false';
      const renderCells = (row: string[], tag: 'th' | 'td') =>
        Array.from({ length: colCount }, (_, idx) => `<${tag}>${escapeHtml(row[idx] ?? '')}</${tag}>`).join('');
      const thead = hasHeader ? `<thead><tr>${renderCells(rows[0], 'th')}</tr></thead>` : '';
      const bodyRows = (hasHeader ? rows.slice(1) : rows)
        .map((r) => `<tr>${renderCells(r, 'td')}</tr>`)
        .join('');
      const caption = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
      return `<figure class="doc-table-figure"><table class="doc-table">${thead}<tbody>${bodyRows}</tbody></table>${
        caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''
      }</figure>`;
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
      if (node.marks?.some((m) => m.type === 'revDelete')) return '';
      return node.text ?? '';
    case 'entityRef': {
      const entityId = String(node.attrs?.entityId ?? '');
      const entity = ctx?.entities.get(entityId);
      return resolveEntityLabel(entity, node.attrs);
    }
    case 'entityImage':
    case 'footnoteRef':
      return '';
    case 'docImage':
      return typeof node.attrs?.caption === 'string' ? node.attrs.caption : '';
    case 'simpleTable': {
      const rawRows = Array.isArray(node.attrs?.rows) ? (node.attrs!.rows as unknown[]) : [];
      return rawRows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.map((c) => (typeof c === 'string' ? c : String(c ?? ''))).join(' | '))
        .join('\n');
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

export function collectRefsInDoc(node: TipTapNode): {
  entityIds: string[];
  blockIds: string[];
  footnoteIds: string[];
} {
  const entityIds: string[] = [];
  const blockIds: string[] = [];
  const footnoteIds: string[] = [];

  const walk = (n: TipTapNode) => {
    if ((n.type === 'entityRef' || n.type === 'entityImage') && n.attrs?.entityId) {
      entityIds.push(String(n.attrs.entityId));
    } else if (n.type === 'blockRef' && n.attrs?.blockId) {
      blockIds.push(String(n.attrs.blockId));
    } else if (n.type === 'footnoteRef' && n.attrs?.footnoteId) {
      footnoteIds.push(String(n.attrs.footnoteId));
    }
    for (const child of n.content ?? []) {
      walk(child);
    }
  };
  walk(node);
  return { entityIds, blockIds, footnoteIds };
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
