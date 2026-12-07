/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  BinderNode,
  Entity,
  EntityFieldKind,
  PronounSlot,
  TipTapNode,
  UnlinkedMentionMatch,
} from '../types.js';
import { resolveEntityLabel } from './entityHelpers.js';
import { loadAllDocs, loadEntities, loadProject, saveDoc } from '../storage/projectStore.js';

interface CandidateTerm {
  entity: Entity;
  term: string;
  field: EntityFieldKind;
  variantId?: string;
  aliasIndex?: number;
  attributeKey?: string;
}

interface TextMatchSpan {
  start: number;
  end: number;
  entity: Entity;
  field: EntityFieldKind;
  variantId?: string;
  aliasIndex?: number;
  pronounSlot?: PronounSlot;
  attributeKey?: string;
  capitalize?: boolean;
  matchedText: string;
}

const PRONOUN_SLOT_ORDER: PronounSlot[] = [
  'subject',
  'possessive',
  'object',
  'possessivePronoun',
  'reflexive',
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCandidates(
  entities: Entity[],
  entityId?: string,
  includeAttributes = false
): CandidateTerm[] {
  const targetEntities = entityId ? entities.filter((e) => e.id === entityId) : entities;
  const raw: CandidateTerm[] = [];
  for (const ent of targetEntities) {
    const seen = new Set<string>();
    const add = (
      term: string,
      field: EntityFieldKind,
      meta?: { variantId?: string; aliasIndex?: number; attributeKey?: string }
    ) => {
      const clean = term.trim();
      const minLen = field === 'attribute' ? 3 : 2;
      if (clean.length < minLen) return;
      const key = `${ent.id}:${clean.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      raw.push({
        entity: ent,
        term: clean,
        field,
        variantId: meta?.variantId,
        aliasIndex: meta?.aliasIndex,
        attributeKey: meta?.attributeKey,
      });
    };

    add(ent.name, 'name');
    for (const v of ent.variants ?? []) {
      add(v.value, 'variant', { variantId: v.id });
    }
    (ent.aliases ?? []).forEach((alias, idx) => {
      add(alias, 'alias', { aliasIndex: idx });
    });
    if (includeAttributes) {
      for (const attr of ent.attributes ?? []) {
        if (attr.key.trim() && attr.value.trim()) {
          add(attr.value, 'attribute', { attributeKey: attr.key.trim() });
        }
      }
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
        found.push({
          start,
          end,
          entity: candidate.entity,
          field: candidate.field,
          variantId: candidate.variantId,
          aliasIndex: candidate.aliasIndex,
          attributeKey: candidate.attributeKey,
          matchedText: m[0],
        });
      }
      if (regex.lastIndex === m.index) regex.lastIndex++;
    }
  }

  return found.sort((a, b) => a.start - b.start);
}

function isCapitalizedWord(word: string): boolean {
  if (!word) return false;
  const first = word.charAt(0);
  return first === first.toUpperCase() && first !== first.toLowerCase();
}

function matchingPronounSlot(entity: Entity, lowerWord: string): PronounSlot | null {
  if (!entity.pronouns) return null;
  for (const slot of PRONOUN_SLOT_ORDER) {
    const val = entity.pronouns[slot]?.trim().toLowerCase();
    if (val && val === lowerWord) {
      return slot;
    }
  }
  return null;
}

function addPronounMatchesInText(
  text: string,
  existingSpans: TextMatchSpan[],
  recentEntities: Entity[],
  paragraphEntities: Entity[],
  targetEntityId?: string
): TextMatchSpan[] {
  if (!text || recentEntities.length === 0) return existingSpans;

  // Collect distinct pronoun words across recently referenced entities
  const wordSet = new Set<string>();
  for (const ent of recentEntities) {
    if (ent.kind !== 'character' || !ent.pronouns) continue;
    for (const slot of PRONOUN_SLOT_ORDER) {
      const val = ent.pronouns[slot]?.trim().toLowerCase();
      if (val && val.length >= 2) wordSet.add(val);
    }
  }
  if (wordSet.size === 0) return existingSpans;

  const alt = Array.from(wordSet).map(escapeRegExp).join('|');
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_])(${alt})(?![\\p{L}\\p{N}_])`, 'giu');
  const out = [...existingSpans];

  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (out.some((s) => start < s.end && end > s.start)) continue;

    const lowerWord = m[0].toLowerCase();
    // Skip if another entity mentioned in this same paragraph also uses this same pronoun word
    const matchingInPara = paragraphEntities.filter((e) => matchingPronounSlot(e, lowerWord) !== null);
    if (matchingInPara.length > 1) continue;

    const candidateEnt = recentEntities.find((e) => matchingPronounSlot(e, lowerWord) !== null);
    if (!candidateEnt) continue;
    if (targetEntityId && candidateEnt.id !== targetEntityId) continue;

    const slot = matchingPronounSlot(candidateEnt, lowerWord);
    if (!slot) continue;

    out.push({
      start,
      end,
      entity: candidateEnt,
      field: 'pronoun',
      pronounSlot: slot,
      capitalize: isCapitalizedWord(m[0]),
      matchedText: m[0],
    });
  }

  return out.sort((a, b) => a.start - b.start);
}

function buildContextPreview(fullText: string, start: number, end: number): string {
  const clean = fullText.replace(/\s+/g, ' ').trim();
  if (clean.length <= 120) return clean;
  const s = Math.max(0, start - 45);
  const e = Math.min(clean.length, end + 60);
  return `${s > 0 ? '…' : ''}${clean.slice(s, e).trim()}${e < clean.length ? '…' : ''}`;
}

export interface EntityScanOptions {
  entityId?: string;
  caseSensitive?: boolean;
  includePronouns?: boolean;
  includeAttributes?: boolean;
}

export async function scanUnlinkedEntityMentions(
  projectId: string,
  opts?: EntityScanOptions
): Promise<{ matches: UnlinkedMentionMatch[]; totalMatches: number }> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const includeAttributes = opts?.includeAttributes ?? false;
  const includePronouns = opts?.includePronouns ?? false;
  const candidates = buildCandidates(entities, opts?.entityId, includeAttributes);
  const caseSensitive = opts?.caseSensitive ?? true;

  if (candidates.length === 0 && !includePronouns) {
    return { matches: [], totalMatches: 0 };
  }

  const docInfos = collectBinderDocsWithPaths(project.binder);
  const grouped = new Map<string, UnlinkedMentionMatch>();
  let totalMatches = 0;

  for (const docInfo of docInfos) {
    const data = docs.get(docInfo.id);
    if (!data) continue;

    let carryRecent: Entity[] = [];

    const processParagraphOrBlock = (node: TipTapNode) => {
      if (node.type === 'codeBlock' || node.type === 'blockRef' || node.type === 'entityImage') {
        return;
      }

      if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') {
        const recent: Entity[] = [...carryRecent];
        const inPara: Entity[] = [];

        const pushRecent = (ent: Entity) => {
          if (ent.kind !== 'character') return;
          if (!inPara.some((x) => x.id === ent.id)) inPara.push(ent);
          const idx = recent.findIndex((x) => x.id === ent.id);
          if (idx >= 0) recent.splice(idx, 1);
          recent.unshift(ent);
        };

        const walkInline = (n: TipTapNode) => {
          if (n.type === 'codeBlock' || n.type === 'blockRef') return;
          if (n.type === 'entityRef') {
            const eid = String(n.attrs?.entityId ?? '');
            const ent = entityMap.get(eid);
            if (ent) pushRecent(ent);
            return;
          }
          if (n.type === 'text' && n.text) {
            let spans = findNonOverlappingMatches(n.text, candidates, caseSensitive);
            for (const s of spans) {
              pushRecent(s.entity);
            }
            if (includePronouns) {
              spans = addPronounMatchesInText(n.text, spans, recent, inPara, opts?.entityId);
            }
            for (const span of spans) {
              totalMatches++;
              const key = `${docInfo.id}::${span.entity.id}::${span.field}::${span.matchedText.toLowerCase()}`;
              const existing = grouped.get(key);
              if (existing) {
                existing.count++;
              } else {
                grouped.set(key, {
                  docId: docInfo.id,
                  docTitle: docInfo.title,
                  docPath: docInfo.path,
                  entityId: span.entity.id,
                  entityName: span.entity.name,
                  matchedText: span.matchedText,
                  field: span.field,
                  ...(span.variantId ? { variantId: span.variantId } : {}),
                  ...(typeof span.aliasIndex === 'number' ? { aliasIndex: span.aliasIndex } : {}),
                  ...(span.pronounSlot ? { pronounSlot: span.pronounSlot } : {}),
                  ...(span.attributeKey ? { attributeKey: span.attributeKey } : {}),
                  ...(span.capitalize ? { capitalize: true } : {}),
                  count: 1,
                  preview: buildContextPreview(n.text, span.start, span.end),
                });
              }
            }
            return;
          }
          for (const c of n.content ?? []) {
            if (node.type === 'listItem' && (c.type === 'bulletList' || c.type === 'orderedList')) {
              processParagraphOrBlock(c);
            } else {
              walkInline(c);
            }
          }
        };

        walkInline(node);
        if (inPara.length > 0) {
          carryRecent = recent.slice(0, 3);
        }
        return;
      }

      for (const child of node.content ?? []) {
        processParagraphOrBlock(child);
      }
    };

    processParagraphOrBlock(data.doc);
  }

  return { matches: Array.from(grouped.values()), totalMatches };
}

export async function linkUnlinkedEntityMentions(
  projectId: string,
  opts?: EntityScanOptions & { docIds?: string[] }
): Promise<{ linkedCount: number; updatedDocIds: string[] }> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const includeAttributes = opts?.includeAttributes ?? false;
  const includePronouns = opts?.includePronouns ?? false;
  const candidates = buildCandidates(entities, opts?.entityId, includeAttributes);
  const caseSensitive = opts?.caseSensitive ?? true;
  const docFilter = opts?.docIds && opts.docIds.length > 0 ? new Set(opts.docIds) : null;

  if (candidates.length === 0 && !includePronouns) {
    return { linkedCount: 0, updatedDocIds: [] };
  }

  let linkedCount = 0;
  const updatedDocIds: string[] = [];
  const docInfos = collectBinderDocsWithPaths(project.binder);

  const buildRefNode = (span: TextMatchSpan): TipTapNode => {
    const attrs: Record<string, unknown> = {
      entityId: span.entity.id,
      field: span.field,
    };
    if (span.variantId) attrs.variantId = span.variantId;
    if (typeof span.aliasIndex === 'number') attrs.aliasIndex = span.aliasIndex;
    if (span.pronounSlot) attrs.pronounSlot = span.pronounSlot;
    if (span.attributeKey) attrs.attributeKey = span.attributeKey;
    if (span.capitalize) attrs.capitalize = true;
    attrs.label = resolveEntityLabel(span.entity, attrs);
    return { type: 'entityRef', attrs };
  };

  for (const docInfo of docInfos) {
    if (docFilter && !docFilter.has(docInfo.id)) continue;
    const data = docs.get(docInfo.id);
    if (!data) continue;

    let carryRecent: Entity[] = [];
    let docChanged = false;

    const transformBlock = (node: TipTapNode): TipTapNode => {
      if (node.type === 'codeBlock' || node.type === 'blockRef' || node.type === 'entityImage') {
        return node;
      }

      if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') {
        const recent: Entity[] = [...carryRecent];
        const inPara: Entity[] = [];

        const pushRecent = (ent: Entity) => {
          if (ent.kind !== 'character') return;
          if (!inPara.some((x) => x.id === ent.id)) inPara.push(ent);
          const idx = recent.findIndex((x) => x.id === ent.id);
          if (idx >= 0) recent.splice(idx, 1);
          recent.unshift(ent);
        };

        const transformInlineList = (nodes: TipTapNode[] | undefined): { next: TipTapNode[]; changed: boolean } => {
          if (!nodes) return { next: [], changed: false };
          const next: TipTapNode[] = [];
          let changed = false;

          for (const child of nodes) {
            if (child.type === 'codeBlock' || child.type === 'blockRef') {
              next.push(child);
              continue;
            }
            if (child.type === 'entityRef') {
              const ent = entityMap.get(String(child.attrs?.entityId ?? ''));
              if (ent) pushRecent(ent);
              next.push(child);
              continue;
            }
            if (node.type === 'listItem' && (child.type === 'bulletList' || child.type === 'orderedList')) {
              const nested = transformBlock(child);
              next.push(nested);
              continue;
            }
            if (child.type === 'text' && child.text) {
              let spans = findNonOverlappingMatches(child.text, candidates, caseSensitive);
              for (const s of spans) {
                pushRecent(s.entity);
              }
              if (includePronouns) {
                spans = addPronounMatchesInText(child.text, spans, recent, inPara, opts?.entityId);
              }
              if (spans.length === 0) {
                next.push(child);
                continue;
              }
              changed = true;
              docChanged = true;
              let cursor = 0;
              for (const span of spans) {
                if (span.start > cursor) {
                  next.push({
                    type: 'text',
                    text: child.text.slice(cursor, span.start),
                    ...(child.marks ? { marks: child.marks } : {}),
                  });
                }
                next.push(buildRefNode(span));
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
              const res = transformInlineList(child.content);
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

        const res = transformInlineList(node.content);
        if (inPara.length > 0) {
          carryRecent = recent.slice(0, 3);
        }
        return res.changed ? { ...node, content: res.next } : node;
      }

      if (node.content && node.content.length > 0) {
        const nextChildren = node.content.map(transformBlock);
        return docChanged ? { ...node, content: nextChildren } : node;
      }
      return node;
    };

    const nextDoc = transformBlock(data.doc);
    if (docChanged) {
      await saveDoc(projectId, { ...data, doc: nextDoc });
      updatedDocIds.push(docInfo.id);
    }
  }

  return { linkedCount, updatedDocIds };
}
