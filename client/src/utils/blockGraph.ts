/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ContentBlock, TipTapNode } from '../types';

export function extractBlockRefIds(doc?: TipTapNode | null): string[] {
  const ids: string[] = [];
  const walk = (node?: TipTapNode | null) => {
    if (!node) return;
    if (node.type === 'blockRef' && node.attrs?.blockId) {
      ids.push(String(node.attrs.blockId));
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };
  walk(doc);
  return ids;
}

/**
 * Returns the set of block IDs that cannot be inserted into `currentBlockId`
 * because doing so would create a direct self-reference or transitive cycle.
 */
export function getCycleCreatingBlockIds(
  currentBlockId: string | null,
  blocks: ContentBlock[]
): Set<string> {
  const blocked = new Set<string>();
  if (!currentBlockId) return blocked;
  blocked.add(currentBlockId);

  const childrenByBlock = new Map<string, string[]>();
  for (const blk of blocks) {
    childrenByBlock.set(blk.id, extractBlockRefIds(blk.doc));
  }

  for (const cand of blocks) {
    if (cand.id === currentBlockId) continue;
    const visited = new Set<string>();
    const queue: string[] = [...(childrenByBlock.get(cand.id) ?? [])];
    while (queue.length > 0) {
      const nextId = queue.shift()!;
      if (nextId === currentBlockId) {
        blocked.add(cand.id);
        break;
      }
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      for (const grandChild of childrenByBlock.get(nextId) ?? []) {
        if (!visited.has(grandChild)) queue.push(grandChild);
      }
    }
  }

  return blocked;
}
