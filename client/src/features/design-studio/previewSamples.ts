/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, DocumentData, TipTapNode } from '../../types';
import { resolveEntityLabel } from '../../utils/entityHelpers';

export type InspectorTab = 'presets' | 'title' | 'chapter' | 'headings' | 'body' | 'quotes' | 'colors' | 'html';

export interface PreviewSampleData {
  chapterTitle: string;
  paragraphs: string[];
  subheading: string;
  quote: string;
}

export function extractPreviewSamples(
  binder: BinderNode[],
  docs: Record<string, DocumentData>,
  entityMap: Map<string, { name: string; variants?: Array<{ id: string; label: string; value: string }> }>
): PreviewSampleData {
  let chapterTitle = 'Chapter Title';
  const paragraphs: string[] = [];
  let subheading = '';
  let quote = '';

  const nodeText = (n: TipTapNode): string => {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'entityRef') {
      const id = String(n.attrs?.entityId ?? '');
      const ent = entityMap.get(id);
      return resolveEntityLabel(ent as never, n.attrs);
    }
    return (n.content ?? []).map(nodeText).join('');
  };

  const orderedDocs: BinderNode[] = [];
  const walk = (nodes: BinderNode[]) => {
    for (const n of nodes) {
      if (!n.includeInCompile) continue;
      if (n.type === 'folder' && chapterTitle === 'Chapter Title') {
        chapterTitle = n.title;
      }
      if (n.type === 'doc') orderedDocs.push(n);
      if (n.children?.length) walk(n.children);
    }
  };
  walk(binder);

  if (chapterTitle === 'Chapter Title' && orderedDocs[0]) {
    chapterTitle = orderedDocs[0].title;
  }

  for (const dn of orderedDocs.slice(0, 4)) {
    const data = docs[dn.id];
    if (!data?.doc?.content) continue;
    for (const block of data.doc.content) {
      if (block.type === 'heading' && !subheading) {
        const t = nodeText(block).trim();
        if (t) subheading = t;
      } else if (block.type === 'blockquote' && !quote) {
        const t = nodeText(block).trim();
        if (t) quote = t;
      } else if (block.type === 'paragraph' && paragraphs.length < 3) {
        const t = nodeText(block).trim();
        if (t) paragraphs.push(t);
      }
    }
  }

  return {
    chapterTitle: chapterTitle || 'The First Meridian',
    paragraphs:
      paragraphs.length > 0
        ? paragraphs
        : [
            'Across quiet pages, typography gives voice to thought. Click any element on this preview page—title, chapter opener, subheading, body text, or quote—to adjust its font, size, spacing, and color directly.',
            'Good book design stays invisible to the reader while shaping every pause, rhythm, and emphasis across the manuscript.',
          ],
    subheading: subheading || 'Section Subheading',
    quote: quote || 'A book is a lens ground cleanly so the reader sees only the world inside.',
  };
}
