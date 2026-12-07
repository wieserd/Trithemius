/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, BookZone } from '../../types';

export interface StructureDropTarget {
  nodeId: string | null;
  targetZone?: BookZone;
  colParentId?: string | null;
  position: 'before' | 'after' | 'inside';
}

export function findNodeById(nodes: BinderNode[], id: string): BinderNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children) {
      const f = findNodeById(n.children, id);
      if (f) return f;
    }
  }
  return null;
}

export function findNodeDepth(nodes: BinderNode[], id: string, depth = 0): number {
  for (const n of nodes) {
    if (n.id === id) return depth;
    if (n.children) {
      const found = findNodeDepth(n.children, id, depth + 1);
      if (found >= 0) return found;
    }
  }
  return -1;
}

export function moveSibling(nodes: BinderNode[], targetId: string, delta: -1 | 1): BinderNode[] {
  const idx = nodes.findIndex((n) => n.id === targetId);
  if (idx >= 0) {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= nodes.length) return nodes;
    const copy = [...nodes];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  }
  return nodes.map((n) => (n.children ? { ...n, children: moveSibling(n.children, targetId, delta) } : n));
}

export function getItemDropPosition(
  el: HTMLElement,
  clientY: number,
  isFolder: boolean
): 'before' | 'after' | 'inside' {
  const rect = el.getBoundingClientRect();
  const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
  if (isFolder) {
    if (ratio < 0.28) return 'before';
    if (ratio > 0.72) return 'after';
    return 'inside';
  }
  return ratio < 0.5 ? 'before' : 'after';
}
