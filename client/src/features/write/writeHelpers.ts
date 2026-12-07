/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, BookZone, TipTapNode } from '../../types';

export type DockSide = 'left' | 'right' | 'hidden';
export type PanelKey = 'structure' | 'blocks' | 'entities' | 'footnotes' | 'inspector';

export interface DockState {
  structure: DockSide;
  blocks: DockSide;
  entities: DockSide;
  footnotes: DockSide;
  inspector: DockSide;
  lastSide: {
    structure: 'left' | 'right';
    blocks: 'left' | 'right';
    entities: 'left' | 'right';
    footnotes: 'left' | 'right';
    inspector: 'left' | 'right';
  };
}

export function loadInitialDockState(): DockState {
  try {
    const raw = localStorage.getItem('trithemius-panel-dock');
    if (raw) {
      const p = JSON.parse(raw) as Partial<DockState>;
      return {
        structure: p.structure === 'right' || p.structure === 'hidden' ? p.structure : 'left',
        blocks: p.blocks === 'right' || p.blocks === 'hidden' ? p.blocks : 'left',
        entities: p.entities === 'right' || p.entities === 'hidden' ? p.entities : 'left',
        footnotes: p.footnotes === 'right' || p.footnotes === 'hidden' ? p.footnotes : 'left',
        inspector:
          p.inspector === 'left' || p.inspector === 'hidden' ? p.inspector : 'right',
        lastSide: {
          structure: p.lastSide?.structure === 'right' ? 'right' : 'left',
          blocks: p.lastSide?.blocks === 'right' ? 'right' : 'left',
          entities: p.lastSide?.entities === 'right' ? 'right' : 'left',
          footnotes: p.lastSide?.footnotes === 'right' ? 'right' : 'left',
          inspector: p.lastSide?.inspector === 'left' ? 'left' : 'right',
        },
      };
    }
  } catch {
    // ignore
  }
  return {
    structure: 'left',
    blocks: 'left',
    entities: 'left',
    footnotes: 'left',
    inspector: 'right',
    lastSide: {
      structure: 'left',
      blocks: 'left',
      entities: 'left',
      footnotes: 'left',
      inspector: 'right',
    },
  };
}

export interface FlatItem {
  node: BinderNode;
  zone: BookZone;
  depth: number;
  trail: BinderNode[];
}

export function flattenBinder(
  nodes: BinderNode[],
  zone: BookZone,
  depth = 0,
  trail: BinderNode[] = []
): FlatItem[] {
  const out: FlatItem[] = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n];
    out.push({ node: n, zone, depth, trail: nextTrail });
    if (n.children && n.children.length > 0) {
      out.push(...flattenBinder(n.children, zone, depth + 1, nextTrail));
    }
  }
  return out;
}

export function countWordsSimple(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/**
 * Remove one matching `blockRef` occurrence (by pre-order index) without touching the
 * source block in the library. Keeps TipTap documents/containers non-empty.
 */
export function removeSingleBlockRefFromTipTap(
  root: TipTapNode,
  targetBlockId: string,
  occurrenceIndex: number
): { doc: TipTapNode; removed: boolean } {
  let seen = 0;
  let removed = false;

  const visit = (node: TipTapNode): TipTapNode => {
    const cloned: TipTapNode = { ...node };
    if (Array.isArray(cloned.content)) {
      const nextContent: TipTapNode[] = [];
      for (const child of cloned.content) {
        if (child.type === 'blockRef' && String(child.attrs?.blockId ?? '') === targetBlockId) {
          const isMatch = seen === occurrenceIndex;
          seen++;
          if (isMatch) {
            removed = true;
            continue;
          }
        }
        nextContent.push(visit(child));
      }
      if (
        nextContent.length === 0 &&
        (cloned.type === 'doc' || cloned.type === 'blockquote' || cloned.type === 'listItem')
      ) {
        nextContent.push({ type: 'paragraph' });
      }
      cloned.content = nextContent;
    }
    return cloned;
  };

  return { doc: visit(root), removed };
}
