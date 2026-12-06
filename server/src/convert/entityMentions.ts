import { BinderNode, Entity, TipTapNode, UnlinkedMentionMatch } from '../types.js';
import { loadAllDocs, loadEntities, loadProject, saveDoc } from '../storage/projectStore.js';

interface CandidateTerm {
  entity: Entity;
  term: string;
  variantId?: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCandidates(entities: Entity[], entityId?: string): CandidateTerm[] {
  const targetEntities = entityId ? entities.filter((e) => e.id === entityId) : entities;
  const raw: CandidateTerm[] = [];
  for (const ent of targetEntities) {
    const seen = new Set<string>();
    const add = (term: string, variantId?: string) => {
      const clean = term.trim();
      if (clean.length < 2) return;
      const key = `${ent.id}:${clean.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      raw.push({ entity: ent, term: clean, variantId });
    };
    add(ent.name);
    for (const v of ent.variants ?? []) {
      add(v.value, v.id);
    }
    for (const alias of ent.aliases ?? []) {
      add(alias);
    }
  }
  return raw.sort((a, b) => b.term.length - a.term.length);
}

function collectBinderDocsWithPaths(
  nodes: BinderNode[],
  trail: string[] = []
): Array<{ id: string; title: string; path: string }> {
  const out: Array<{ id: string; title: string; path: string }> = [];
  for (const node of nodes) {
    const nextTrail = [...trail, node.title];
    if (node.type === 'doc') {
      out.push({ id: node.id, title: node.title, path: nextTrail.join(' > ') });
    }
    if (node.children && node.children.length > 0) {
      out.push(...collectBinderDocsWithPaths(node.children, nextTrail));
    }
  }
  return out;
}

interface TextMatchSpan {
  start: number;
  end: number;
  candidate: CandidateTerm;
  matchedText: string;
}

function findNonOverlappingMatches(
  text: string,
  candidates: CandidateTerm[],
  caseSensitive: boolean
): TextMatchSpan[] {
  if (!text || candidates.length === 0) return [];
  const flags = caseSensitive ? 'gu' : 'giu';
  const found: TextMatchSpan[] = [];

  for (const candidate of candidates) {
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])(${escapeRegExp(candidate.term)})(?![\\p{L}\\p{N}_])`, flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = found.some((span) => start < span.end && end > span.start);
      if (!overlaps) {
        found.push({ start, end, candidate, matchedText: m[0] });
      }
      if (regex.lastIndex === m.index) regex.lastIndex++;
    }
  }

  return found.sort((a, b) => a.start - b.start);
}

function buildContextPreview(fullText: string, start: number, end: number): string {
  const clean = fullText.replace(/\s+/g, ' ').trim();
  if (clean.length <= 120) return clean;
  const s = Math.max(0, start - 45);
  const e = Math.min(clean.length, end + 60);
  return `${s > 0 ? '…' : ''}${clean.slice(s, e).trim()}${e < clean.length ? '…' : ''}`;
}

export async function scanUnlinkedEntityMentions(
  projectId: string,
  opts?: { entityId?: string; caseSensitive?: boolean }
): Promise<{ matches: UnlinkedMentionMatch[]; totalMatches: number }> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const candidates = buildCandidates(entities, opts?.entityId);
  const caseSensitive = opts?.caseSensitive ?? true;

  if (candidates.length === 0) {
    return { matches: [], totalMatches: 0 };
  }

  const docInfos = collectBinderDocsWithPaths(project.binder);
  const grouped = new Map<string, UnlinkedMentionMatch>();
  let totalMatches = 0;

  for (const docInfo of docInfos) {
    const data = docs.get(docInfo.id);
    if (!data) continue;

    const walk = (node: TipTapNode) => {
      if (node.type === 'codeBlock' || node.type === 'entityRef' || node.type === 'blockRef') {
        return;
      }
      if (node.type === 'text' && node.text) {
        const spans = findNonOverlappingMatches(node.text, candidates, caseSensitive);
        for (const span of spans) {
          totalMatches++;
          const key = `${docInfo.id}::${span.candidate.entity.id}::${span.matchedText.toLowerCase()}`;
          const existing = grouped.get(key);
          if (existing) {
            existing.count++;
          } else {
            grouped.set(key, {
              docId: docInfo.id,
              docTitle: docInfo.title,
              docPath: docInfo.path,
              entityId: span.candidate.entity.id,
              entityName: span.candidate.entity.name,
              matchedText: span.matchedText,
              ...(span.candidate.variantId ? { variantId: span.candidate.variantId } : {}),
              count: 1,
              preview: buildContextPreview(node.text, span.start, span.end),
            });
          }
        }
        return;
      }
      for (const child of node.content ?? []) {
        walk(child);
      }
    };

    walk(data.doc);
  }

  return { matches: Array.from(grouped.values()), totalMatches };
}

export async function linkUnlinkedEntityMentions(
  projectId: string,
  opts?: { entityId?: string; docIds?: string[]; caseSensitive?: boolean }
): Promise<{ linkedCount: number; updatedDocIds: string[] }> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const candidates = buildCandidates(entities, opts?.entityId);
  const caseSensitive = opts?.caseSensitive ?? true;
  const docFilter = opts?.docIds && opts.docIds.length > 0 ? new Set(opts.docIds) : null;

  if (candidates.length === 0) {
    return { linkedCount: 0, updatedDocIds: [] };
  }

  let linkedCount = 0;
  const updatedDocIds: string[] = [];

  const docInfos = collectBinderDocsWithPaths(project.binder);

  const transformChildren = (nodes: TipTapNode[] | undefined): { next: TipTapNode[]; changed: boolean } => {
    if (!nodes) return { next: [], changed: false };
    const next: TipTapNode[] = [];
    let changed = false;

    for (const child of nodes) {
      if (child.type === 'codeBlock' || child.type === 'entityRef' || child.type === 'blockRef') {
        next.push(child);
        continue;
      }

      if (child.type === 'text' && child.text) {
        const spans = findNonOverlappingMatches(child.text, candidates, caseSensitive);
        if (spans.length === 0) {
          next.push(child);
          continue;
        }
        changed = true;
        let cursor = 0;
        for (const span of spans) {
          if (span.start > cursor) {
            next.push({
              type: 'text',
              text: child.text.slice(cursor, span.start),
              ...(child.marks ? { marks: child.marks } : {}),
            });
          }
          next.push({
            type: 'entityRef',
            attrs: {
              entityId: span.candidate.entity.id,
              label: span.candidate.entity.name,
              ...(span.candidate.variantId ? { variantId: span.candidate.variantId } : {}),
            },
          });
          linkedCount++;
          cursor = span.end;
        }
        if (cursor < child.text.length) {
          next.push({
            type: 'text',
            text: child.text.slice(cursor),
            ...(child.marks ? { marks: child.marks } : {}),
          });
        }
        continue;
      }

      if (child.content && child.content.length > 0) {
        const res = transformChildren(child.content);
        if (res.changed) {
          changed = true;
          next.push({ ...child, content: res.next });
        } else {
          next.push(child);
        }
      } else {
        next.push(child);
      }
    }

    return { next, changed };
  };

  for (const docInfo of docInfos) {
    if (docFilter && !docFilter.has(docInfo.id)) continue;
    const data = docs.get(docInfo.id);
    if (!data) continue;
    const res = transformChildren(data.doc.content);
    if (res.changed) {
      await saveDoc(projectId, {
        ...data,
        doc: { ...data.doc, content: res.next },
      });
      updatedDocIds.push(docInfo.id);
    }
  }

  return { linkedCount, updatedDocIds };
}
