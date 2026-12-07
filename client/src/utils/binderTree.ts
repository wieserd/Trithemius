/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode } from '../types';

export interface NativeDragDetail {
  phase: 'over' | 'leave' | 'drop';
  x?: number;
  y?: number;
  count?: number;
  paths?: string[];
}

export interface DropImportPayload {
  files?: File[];
  paths?: string[];
  parentFolderId?: string;
  afterNodeId?: string;
  beforeNodeId?: string;
  appendToDocId?: string;
  splitByHeading?: boolean;
}

export const BLOCK_MOVE_MIME = 'application/x-trithemius-block-move';

export interface BlockMovePayload {
  blockId: string;
  displayMode?: string;
  sourceDocId: string;
  sourcePos?: number;
  occurrenceIndex: number;
}

export function hasExternalFiles(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types ?? []);
  if (
    types.includes('application/x-trithemius-node') ||
    types.includes('application/x-trithemius-block') ||
    types.includes(BLOCK_MOVE_MIME) ||
    types.includes('application/x-trithemius-entity') ||
    types.includes('application/x-trithemius-panel')
  ) {
    return false;
  }
  return dt.files.length > 0 || types.includes('Files');
}

export function isBlockDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes('application/x-trithemius-block');
}

export function isBlockMoveDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes(BLOCK_MOVE_MIME);
}

export function isEntityDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes('application/x-trithemius-entity');
}

export function isPanelDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes('application/x-trithemius-panel');
}

export function findNodeInTree(nodes: BinderNode[], id: string): BinderNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children) {
      const found = findNodeInTree(n.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function isDescendant(nodes: BinderNode[], ancestorId: string, targetId: string): boolean {
  const ancestor = findNodeInTree(nodes, ancestorId);
  if (!ancestor || !ancestor.children) return false;
  return Boolean(findNodeInTree(ancestor.children, targetId));
}

export function collectParentIds(nodes: BinderNode[]): string[] {
  const ids: string[] = [];
  for (const n of nodes) {
    if (n.children && n.children.length > 0) {
      ids.push(n.id);
      ids.push(...collectParentIds(n.children));
    }
  }
  return ids;
}

export function findAncestorIds(
  nodes: BinderNode[],
  targetId: string,
  trail: string[] = []
): string[] | null {
  for (const n of nodes) {
    if (n.id === targetId) return trail;
    if (n.children && n.children.length > 0) {
      const found = findAncestorIds(n.children, targetId, [...trail, n.id]);
      if (found) return found;
    }
  }
  return null;
}

function cloneTreeWithoutNode(
  nodes: BinderNode[],
  removeId: string
): { list: BinderNode[]; removed: BinderNode | null } {
  let removed: BinderNode | null = null;
  const list: BinderNode[] = [];
  for (const n of nodes) {
    if (n.id === removeId) {
      removed = { ...n, ...(n.children ? { children: [...n.children] } : {}) };
      continue;
    }
    if (n.children) {
      const childRes = cloneTreeWithoutNode(n.children, removeId);
      if (childRes.removed) removed = childRes.removed;
      list.push({ ...n, children: childRes.list });
    } else {
      list.push({ ...n });
    }
  }
  return { list, removed };
}

function insertIntoTree(
  nodes: BinderNode[],
  targetId: string,
  nodeToInsert: BinderNode,
  position: 'before' | 'after' | 'inside'
): { list: BinderNode[]; inserted: boolean } {
  let inserted = false;
  const out: BinderNode[] = [];

  for (const n of nodes) {
    if (n.id === targetId) {
      inserted = true;
      if (position === 'before') {
        out.push(nodeToInsert, n);
      } else if (position === 'after') {
        out.push(n, nodeToInsert);
      } else {
        out.push({
          ...n,
          children: [...(n.children ?? []), nodeToInsert],
        });
      }
      continue;
    }

    if (n.children && !inserted) {
      const childRes = insertIntoTree(n.children, targetId, nodeToInsert, position);
      if (childRes.inserted) {
        inserted = true;
        out.push({ ...n, children: childRes.list });
        continue;
      }
    }

    out.push(n);
  }

  return { list: out, inserted };
}

export function moveNodeInTree(
  binder: BinderNode[],
  dragId: string,
  targetId: string | null,
  position: 'before' | 'after' | 'inside'
): BinderNode[] {
  if (dragId === targetId) return binder;
  if (targetId && isDescendant(binder, dragId, targetId)) return binder;

  const { list: stripped, removed } = cloneTreeWithoutNode(binder, dragId);
  if (!removed) return binder;

  if (targetId === null) {
    return [...stripped, removed];
  }

  const { list, inserted } = insertIntoTree(stripped, targetId, removed, position);
  return inserted ? list : binder;
}
