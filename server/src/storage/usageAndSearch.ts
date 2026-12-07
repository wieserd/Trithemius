/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, ContentBlock, Entity, Footnote, IndirectUsageLocation, UsageStat } from '../types.js';
import {
  collectRefsInDoc,
  extractEntitySnippets,
  ResolveContext,
  tipTapToPlainText,
} from '../convert/tiptapHtml.js';
import { flattenAllZoneDocs } from './binderHelpers.js';
import { loadBlocks } from './blockStore.js';
import { loadAllDocs } from './docStore.js';
import { loadEntities } from './entityStore.js';
import { loadProject } from './projectMetaStore.js';

export function buildResolveContext(
  entities: Entity[],
  blocks: ContentBlock[],
  footnotes: Footnote[] = []
): ResolveContext {
  return {
    entities: new Map(entities.map((e) => [e.id, e])),
    blocks: new Map(blocks.map((b) => [b.id, b])),
    footnotes: new Map(footnotes.map((f) => [f.id, f])),
  };
}

export async function computeUsageStats(projectId: string): Promise<{
  entityUsage: Record<string, UsageStat>;
  blockUsage: Record<string, UsageStat>;
}> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const blocks = await loadBlocks(projectId);
  const resolveCtx = buildResolveContext(entities, blocks);

  const entityUsage: Record<string, UsageStat> = {};
  const blockUsage: Record<string, UsageStat> = {};

  const ensureStat = (map: Record<string, UsageStat>, id: string): UsageStat => {
    if (!map[id]) map[id] = { count: 0, docIds: [], locations: [] };
    return map[id];
  };

  const recordRef = (
    map: Record<string, UsageStat>,
    refId: string,
    owner: { docId: string; title: string; path: string; isDoc: boolean },
    snippets?: string[]
  ) => {
    const stat = ensureStat(map, refId);
    stat.count++;
    if (owner.isDoc) {
      if (!stat.docIds.includes(owner.docId)) {
        stat.docIds.push(owner.docId);
      }
      const existingLoc = stat.locations.find((l) => l.docId === owner.docId);
      if (existingLoc) {
        existingLoc.count++;
      } else {
        stat.locations.push({
          docId: owner.docId,
          title: owner.title,
          path: owner.path,
          count: 1,
          ...(snippets && snippets.length > 0 ? { snippets } : {}),
        });
      }
    }
  };

  const walkWithTrail = (nodes: BinderNode[], trail: string[]) => {
    for (const node of nodes) {
      const nextTrail = [...trail, node.title];
      if (node.type === 'doc') {
        const doc = docs.get(node.id);
        if (doc) {
          const { entityIds, blockIds } = collectRefsInDoc(doc.doc);
          const snippetMap = entityIds.length > 0 ? extractEntitySnippets(doc.doc, resolveCtx) : null;
          const owner = {
            docId: node.id,
            title: node.title,
            path: nextTrail.join(' > '),
            isDoc: true,
          };
          for (const eid of entityIds) {
            recordRef(entityUsage, eid, owner, snippetMap?.get(eid));
          }
          for (const bid of blockIds) recordRef(blockUsage, bid, owner);
        }
      }
      if (node.children && node.children.length > 0) {
        walkWithTrail(node.children, nextTrail);
      }
    }
  };

  walkWithTrail(project.frontMatter ?? [], ['Front Matter']);
  walkWithTrail(project.binder, []);
  walkWithTrail(project.backMatter ?? [], ['Back Matter']);

  for (const blk of blocks) {
    const { entityIds, blockIds } = collectRefsInDoc(blk.doc);
    const owner = { docId: blk.id, title: blk.title, path: blk.title, isDoc: false };
    for (const eid of entityIds) recordRef(entityUsage, eid, owner);
    for (const bid of blockIds) {
      recordRef(blockUsage, bid, owner);
      const childStat = ensureStat(blockUsage, bid);
      if (!childStat.parentBlocks) childStat.parentBlocks = [];
      const existingParent = childStat.parentBlocks.find((p) => p.blockId === blk.id);
      if (existingParent) {
        existingParent.count++;
      } else {
        childStat.parentBlocks.push({ blockId: blk.id, title: blk.title, count: 1 });
      }
    }
  }

  for (const [bid, stat] of Object.entries(blockUsage)) {
    const parents = stat.parentBlocks;
    if (!parents || parents.length === 0) continue;

    const queue: Array<{
      ancestorId: string;
      chain: string[];
      viaBlockId: string;
      multiplier: number;
      pathIds: Set<string>;
    }> = [];

    for (const p of parents) {
      if (p.blockId !== bid) {
        queue.push({
          ancestorId: p.blockId,
          chain: [p.title],
          viaBlockId: p.blockId,
          multiplier: p.count,
          pathIds: new Set([bid, p.blockId]),
        });
      }
    }

    const indirectMap = new Map<string, IndirectUsageLocation>();
    let steps = 0;
    while (queue.length > 0 && steps < 500) {
      steps++;
      const curr = queue.shift()!;
      const ancestorStat = blockUsage[curr.ancestorId];
      if (!ancestorStat) continue;

      const viaLabel = curr.chain.join(' › ');
      for (const loc of ancestorStat.locations) {
        const key = `${loc.docId}::${viaLabel}`;
        const existing = indirectMap.get(key);
        const addedCount = loc.count * curr.multiplier;
        if (existing) {
          existing.count += addedCount;
        } else {
          indirectMap.set(key, {
            docId: loc.docId,
            title: loc.title,
            path: loc.path,
            viaBlockId: curr.viaBlockId,
            viaBlockTitle: viaLabel,
            count: addedCount,
          });
        }
      }

      for (const gp of ancestorStat.parentBlocks ?? []) {
        if (!curr.pathIds.has(gp.blockId)) {
          const nextPath = new Set(curr.pathIds);
          nextPath.add(gp.blockId);
          queue.push({
            ancestorId: gp.blockId,
            chain: [gp.title, ...curr.chain],
            viaBlockId: curr.viaBlockId,
            multiplier: curr.multiplier * gp.count,
            pathIds: nextPath,
          });
        }
      }
    }

    if (indirectMap.size > 0) {
      stat.indirectLocations = Array.from(indirectMap.values());
    }
  }

  return { entityUsage, blockUsage };
}

export async function searchProject(projectId: string, query: string): Promise<
  Array<{ id: string; kind: 'doc' | 'entity' | 'block'; title: string; snippet: string }>
> {
  const q = query.trim().toLowerCase();
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const blocks = await loadBlocks(projectId);
  const ctx = buildResolveContext(entities, blocks);

  const results: Array<{ id: string; kind: 'doc' | 'entity' | 'block'; title: string; snippet: string }> = [];

  for (const node of flattenAllZoneDocs(project, false)) {
    const doc = docs.get(node.id);
    const text = doc ? tipTapToPlainText(doc.doc, ctx) : '';
    if (!q || node.title.toLowerCase().includes(q) || text.toLowerCase().includes(q)) {
      const idx = q ? text.toLowerCase().indexOf(q) : 0;
      const start = Math.max(0, idx - 40);
      const snippet = text.slice(start, start + 140).replace(/\s+/g, ' ').trim();
      results.push({ id: node.id, kind: 'doc', title: node.title, snippet });
    }
  }

  for (const ent of entities) {
    const haystack = [
      ent.name,
      ent.shortDescription ?? '',
      ent.folder ?? '',
      ent.notes,
      ...ent.aliases,
      ...(ent.variants ?? []).map((v) => `${v.label} ${v.value}`),
      ...(ent.attributes ?? []).map((a) => `${a.key} ${a.value}`),
    ]
      .join(' ')
      .toLowerCase();
    if (!q || haystack.includes(q)) {
      results.push({
        id: ent.id,
        kind: 'entity',
        title: ent.name,
        snippet: `${ent.kind} — ${ent.shortDescription || ent.notes.slice(0, 80)}`,
      });
    }
  }

  for (const blk of blocks) {
    const text = tipTapToPlainText(blk.doc, ctx);
    if (!q || blk.title.toLowerCase().includes(q) || text.toLowerCase().includes(q)) {
      results.push({ id: blk.id, kind: 'block', title: blk.title, snippet: text.slice(0, 120) });
    }
  }

  return results;
}
