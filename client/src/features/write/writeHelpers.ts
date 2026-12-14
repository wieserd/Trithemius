/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, BookZone, ContentBlock, Entity, TipTapNode, WritingHistoryEntry } from '../../types';
import { resolveEntityLabel } from '../../utils/entityHelpers';

export type DockSide = 'left' | 'right' | 'hidden';
export type PanelKey = 'structure' | 'blocks' | 'entities' | 'footnotes' | 'inspector' | 'editing';

export interface DockState {
  structure: DockSide;
  blocks: DockSide;
  entities: DockSide;
  footnotes: DockSide;
  inspector: DockSide;
  editing: DockSide;
  lastSide: {
    structure: 'left' | 'right';
    blocks: 'left' | 'right';
    entities: 'left' | 'right';
    footnotes: 'left' | 'right';
    inspector: 'left' | 'right';
    editing: 'left' | 'right';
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
        editing:
          p.editing === 'left' || p.editing === 'right' ? p.editing : 'hidden',
        lastSide: {
          structure: p.lastSide?.structure === 'right' ? 'right' : 'left',
          blocks: p.lastSide?.blocks === 'right' ? 'right' : 'left',
          entities: p.lastSide?.entities === 'right' ? 'right' : 'left',
          footnotes: p.lastSide?.footnotes === 'right' ? 'right' : 'left',
          inspector: p.lastSide?.inspector === 'left' ? 'left' : 'right',
          editing: p.lastSide?.editing === 'left' ? 'left' : 'right',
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
    editing: 'hidden',
    lastSide: {
      structure: 'left',
      blocks: 'left',
      entities: 'left',
      footnotes: 'left',
      inspector: 'right',
      editing: 'right',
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

export function countTipTapChars(
  root: TipTapNode | undefined,
  entities?: Map<string, Entity>,
  blocks?: Map<string, ContentBlock>,
  visited = new Set<string>()
): { chars: number; charsNoSpaces: number } {
  if (!root) return { chars: 0, charsNoSpaces: 0 };
  const chunks: string[] = [];

  const visit = (node: TipTapNode, seenBlocks: Set<string>) => {
    switch (node.type) {
      case 'text':
        if (node.text) chunks.push(node.text);
        return;
      case 'hardBreak':
        chunks.push('\n');
        return;
      case 'entityRef': {
        const entityId = String(node.attrs?.entityId ?? '');
        const ent = entities?.get(entityId);
        const label = resolveEntityLabel(ent, node.attrs);
        if (label) chunks.push(label);
        return;
      }
      case 'docImage': {
        const cap = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
        if (cap) chunks.push(cap);
        return;
      }
      case 'simpleTable': {
        const rawRows = Array.isArray(node.attrs?.rows) ? (node.attrs!.rows as unknown[]) : [];
        for (const r of rawRows) {
          if (Array.isArray(r)) {
            const line = r.map((c) => String(c ?? '')).filter(Boolean).join(' ');
            if (line) chunks.push(line);
          }
        }
        return;
      }
      case 'blockRef': {
        const blockId = String(node.attrs?.blockId ?? '');
        const blk = blocks?.get(blockId);
        if (blk && !seenBlocks.has(blockId)) {
          const nextSeen = new Set(seenBlocks);
          nextSeen.add(blockId);
          visit(blk.doc, nextSeen);
        }
        return;
      }
      default:
        if (Array.isArray(node.content)) {
          for (let i = 0; i < node.content.length; i++) {
            visit(node.content[i], seenBlocks);
          }
          if (
            (node.type === 'paragraph' || node.type === 'heading' || node.type === 'blockquote') &&
            chunks.length > 0
          ) {
            chunks.push(' ');
          }
        }
    }
  };

  visit(root, visited);
  const full = chunks.join('').replace(/\s+/g, ' ').trim();
  const noSpaces = full.replace(/\s+/g, '');
  return { chars: full.length, charsNoSpaces: noSpaces.length };
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function computeWritingStreak(
  history: WritingHistoryEntry[] | undefined,
  todayWordsAdded: number,
  todayIso = new Date().toISOString().slice(0, 10)
): { currentStreak: number; bestStreak: number } {
  const byDate = new Map<string, number>();
  for (const h of history ?? []) {
    if (h && typeof h.date === 'string' && h.wordsAdded > 0) {
      byDate.set(h.date, Math.max(byDate.get(h.date) ?? 0, h.wordsAdded));
    }
  }
  if (todayWordsAdded > 0) {
    byDate.set(todayIso, Math.max(byDate.get(todayIso) ?? 0, todayWordsAdded));
  }

  let currentStreak = 0;
  let cursor = byDate.has(todayIso) ? todayIso : addDaysIso(todayIso, -1);
  while ((byDate.get(cursor) ?? 0) > 0) {
    currentStreak++;
    cursor = addDaysIso(cursor, -1);
  }

  const activeDates = Array.from(byDate.keys()).sort();
  let bestStreak = currentStreak;
  let run = 0;
  let prev: string | null = null;
  for (const d of activeDates) {
    if (prev && addDaysIso(prev, 1) === d) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }

  return { currentStreak, bestStreak };
}
