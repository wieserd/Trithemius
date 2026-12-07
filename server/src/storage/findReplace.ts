/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, TipTapMark, TipTapNode } from '../types.js';
import { loadBlocks, saveBlock } from './blockStore.js';
import { loadAllDocs, saveDoc } from './docStore.js';
import { loadProject } from './projectMetaStore.js';
import { createDocSnapshot } from './snapshotStore.js';

export interface FindReplaceOptions {
  query: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

export interface FindMatchHit {
  index: number;
  matchText: string;
  snippetBefore: string;
  snippetAfter: string;
}

export interface FindResultItem {
  id: string;
  kind: 'doc' | 'block';
  title: string;
  path: string;
  matches: FindMatchHit[];
}

export interface FindProjectResponse {
  totalMatches: number;
  items: FindResultItem[];
}

export interface ReplaceProjectResponse {
  replacedCount: number;
  affectedDocIds: string[];
  affectedBlockIds: string[];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(opts: FindReplaceOptions): RegExp {
  const query = opts.query ?? '';
  if (!query) {
    throw new Error('Search query is required');
  }
  const flags = `g${opts.matchCase ? '' : 'i'}u`;
  if (opts.regex) {
    try {
      return new RegExp(query, flags);
    } catch (err) {
      throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const escaped = escapeRegExp(query);
  const pattern = opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  return new RegExp(pattern, flags);
}

interface TextSegment {
  childIndex: number;
  start: number;
  end: number;
  text: string;
  marks?: TipTapMark[];
}

interface TextRun {
  segments: TextSegment[];
  fullText: string;
}

function collectTextRuns(children: TipTapNode[]): TextRun[] {
  const runs: TextRun[] = [];
  let curSegments: TextSegment[] = [];
  let curOffset = 0;
  let curText = '';

  const flush = () => {
    if (curSegments.length > 0) {
      runs.push({ segments: curSegments, fullText: curText });
      curSegments = [];
      curOffset = 0;
      curText = '';
    }
  };

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === 'text') {
      const t = child.text ?? '';
      const start = curOffset;
      const end = start + t.length;
      curSegments.push({
        childIndex: i,
        start,
        end,
        text: t,
        marks: child.marks,
      });
      curText += t;
      curOffset = end;
    } else {
      flush();
    }
  }
  flush();
  return runs;
}

function collectMatchesInRun(text: string, re: RegExp): Array<{ start: number; end: number; matchText: string }> {
  const out: Array<{ start: number; end: number; matchText: string }> = [];
  const localRe = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = localRe.exec(text)) !== null) {
    if (m[0].length === 0) {
      localRe.lastIndex = m.index + 1;
      continue;
    }
    out.push({ start: m.index, end: m.index + m[0].length, matchText: m[0] });
  }
  return out;
}

export function searchTipTapNode(root: TipTapNode, opts: FindReplaceOptions): FindMatchHit[] {
  const re = buildSearchRegex(opts);
  const hits: FindMatchHit[] = [];

  const visit = (node: TipTapNode) => {
    if (!Array.isArray(node.content) || node.content.length === 0) return;
    if (node.content.some((c) => c.type === 'text')) {
      const runs = collectTextRuns(node.content);
      for (const run of runs) {
        const matches = collectMatchesInRun(run.fullText, re);
        for (const m of matches) {
          const bStart = Math.max(0, m.start - 36);
          const aEnd = Math.min(run.fullText.length, m.end + 36);
          hits.push({
            index: hits.length,
            matchText: m.matchText,
            snippetBefore: (bStart > 0 ? '…' : '') + run.fullText.slice(bStart, m.start),
            snippetAfter: run.fullText.slice(m.end, aEnd) + (aEnd < run.fullText.length ? '…' : ''),
          });
        }
      }
    }
    for (const child of node.content) {
      if (child.type !== 'text' && Array.isArray(child.content)) {
        visit(child);
      }
    }
  };

  visit(root);
  return hits;
}

export function replaceInTipTapNode(
  root: TipTapNode,
  opts: FindReplaceOptions,
  replacement: string,
  targetMatchIndex?: number
): { doc: TipTapNode; replacedCount: number } {
  const re = buildSearchRegex(opts);
  const singleMatchRe = opts.regex
    ? new RegExp(re.source, re.flags.replace(/g/g, ''))
    : null;
  let runningMatchIdx = 0;
  let replacedCount = 0;

  const visit = (node: TipTapNode): TipTapNode => {
    if (!Array.isArray(node.content) || node.content.length === 0) {
      return { ...node };
    }

    const clonedChildren = node.content.map((child) =>
      child.type !== 'text' && Array.isArray(child.content) ? visit(child) : { ...child }
    );

    if (!clonedChildren.some((c) => c.type === 'text')) {
      return { ...node, content: clonedChildren };
    }

    const runs = collectTextRuns(clonedChildren);
    const runReplacements: Array<{
      run: TextRun;
      items: Array<{ start: number; end: number; replacementText: string }>;
    }> = [];

    for (const run of runs) {
      const matches = collectMatchesInRun(run.fullText, re);
      const selected: Array<{ start: number; end: number; replacementText: string }> = [];
      for (const m of matches) {
        const currentIdx = runningMatchIdx++;
        if (targetMatchIndex !== undefined && currentIdx !== targetMatchIndex) continue;
        const repText = singleMatchRe ? m.matchText.replace(singleMatchRe, replacement) : replacement;
        selected.push({ start: m.start, end: m.end, replacementText: repText });
      }
      if (selected.length > 0) {
        runReplacements.push({ run, items: selected });
      }
    }

    if (runReplacements.length === 0) {
      return { ...node, content: clonedChildren };
    }

    const replacementsByChildIdx = new Map<number, TipTapNode[]>();
    for (const { run, items } of runReplacements) {
      const workingSegments = run.segments.map((s) => ({ ...s }));
      // Apply in reverse order so offsets within workingSegments remain valid
      for (let idx = items.length - 1; idx >= 0; idx--) {
        const { start, end, replacementText } = items[idx];
        replacedCount++;
        let insertedReplacement = false;
        for (const seg of workingSegments) {
          if (seg.end <= start || seg.start >= end) continue;
          const localStart = Math.max(0, start - seg.start);
          const localEnd = Math.min(seg.text.length, end - seg.start);
          const prefix = seg.text.slice(0, localStart);
          const suffix = seg.text.slice(localEnd);
          if (!insertedReplacement) {
            seg.text = `${prefix}${replacementText}${suffix}`;
            insertedReplacement = true;
          } else {
            seg.text = `${prefix}${suffix}`;
          }
        }
      }
      for (const seg of workingSegments) {
        replacementsByChildIdx.set(
          seg.childIndex,
          seg.text.length > 0
            ? [
                {
                  type: 'text',
                  text: seg.text,
                  ...(seg.marks && seg.marks.length > 0 ? { marks: seg.marks } : {}),
                },
              ]
            : []
        );
      }
    }

    const rebuiltChildren: TipTapNode[] = [];
    for (let i = 0; i < clonedChildren.length; i++) {
      const mapped = replacementsByChildIdx.get(i);
      if (mapped) {
        rebuiltChildren.push(...mapped);
      } else {
        rebuiltChildren.push(clonedChildren[i]);
      }
    }

    return {
      ...node,
      content: rebuiltChildren,
    };
  };

  const nextDoc = visit(root);
  return { doc: nextDoc, replacedCount };
}

interface OrderedDocMeta {
  id: string;
  title: string;
  path: string;
}

function collectOrderedDocMeta(
  frontMatter: BinderNode[] | undefined,
  binder: BinderNode[],
  backMatter: BinderNode[] | undefined
): OrderedDocMeta[] {
  const out: OrderedDocMeta[] = [];
  const walk = (nodes: BinderNode[], trail: string[]) => {
    for (const node of nodes) {
      const nextTrail = [...trail, node.title];
      if (node.type === 'doc') {
        out.push({ id: node.id, title: node.title, path: nextTrail.join(' › ') });
      }
      if (node.children?.length) {
        walk(node.children, nextTrail);
      }
    }
  };
  walk(frontMatter ?? [], ['Front Matter']);
  walk(binder, []);
  walk(backMatter ?? [], ['Back Matter']);
  return out;
}

export async function findInProject(
  projectId: string,
  opts: FindReplaceOptions & { docId?: string; includeBlocks?: boolean }
): Promise<FindProjectResponse> {
  buildSearchRegex(opts);
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const ordered = collectOrderedDocMeta(project.frontMatter, project.binder, project.backMatter);

  const items: FindResultItem[] = [];
  let totalMatches = 0;

  const targetDocs = opts.docId ? ordered.filter((d) => d.id === opts.docId) : ordered;
  for (const meta of targetDocs) {
    const docData = docs.get(meta.id);
    if (!docData) continue;
    const matches = searchTipTapNode(docData.doc, opts);
    if (matches.length > 0) {
      totalMatches += matches.length;
      items.push({
        id: meta.id,
        kind: 'doc',
        title: meta.title,
        path: meta.path,
        matches,
      });
    }
  }

  if (opts.includeBlocks && !opts.docId) {
    const blocks = await loadBlocks(projectId);
    for (const blk of blocks) {
      const matches = searchTipTapNode(blk.doc, opts);
      if (matches.length > 0) {
        totalMatches += matches.length;
        items.push({
          id: blk.id,
          kind: 'block',
          title: blk.title,
          path: blk.folder ? `Blocks › ${blk.folder}` : 'Blocks',
          matches,
        });
      }
    }
  }

  return { totalMatches, items };
}

export async function replaceInProject(
  projectId: string,
  opts: FindReplaceOptions & {
    replacement: string;
    docId?: string;
    blockId?: string;
    matchIndex?: number;
    includeBlocks?: boolean;
  }
): Promise<ReplaceProjectResponse> {
  buildSearchRegex(opts);
  const replacement = opts.replacement ?? '';
  const affectedDocIds: string[] = [];
  const affectedBlockIds: string[] = [];
  let replacedCount = 0;

  if (opts.blockId) {
    const blocks = await loadBlocks(projectId);
    const blk = blocks.find((b) => b.id === opts.blockId);
    if (blk) {
      const res = replaceInTipTapNode(blk.doc, opts, replacement, opts.matchIndex);
      if (res.replacedCount > 0) {
        await saveBlock(projectId, {
          id: blk.id,
          title: blk.title,
          folder: blk.folder,
          tags: blk.tags,
          doc: res.doc,
        });
        replacedCount += res.replacedCount;
        affectedBlockIds.push(blk.id);
      }
    }
    return { replacedCount, affectedDocIds, affectedBlockIds };
  }

  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const ordered = collectOrderedDocMeta(project.frontMatter, project.binder, project.backMatter);
  const targetDocs = opts.docId ? ordered.filter((d) => d.id === opts.docId) : ordered;

  for (const meta of targetDocs) {
    const docData = docs.get(meta.id);
    if (!docData) continue;
    const res = replaceInTipTapNode(
      docData.doc,
      opts,
      replacement,
      opts.docId ? opts.matchIndex : undefined
    );
    if (res.replacedCount > 0) {
      if (opts.matchIndex === undefined) {
        await createDocSnapshot(projectId, meta.id, {
          label: 'Before Replace All',
          auto: true,
          docOverride: docData,
        }).catch(() => {});
      }
      await saveDoc(projectId, {
        ...docData,
        doc: res.doc,
      });
      replacedCount += res.replacedCount;
      affectedDocIds.push(meta.id);
    }
  }

  if (opts.includeBlocks && !opts.docId) {
    const blocks = await loadBlocks(projectId);
    for (const blk of blocks) {
      const res = replaceInTipTapNode(blk.doc, opts, replacement);
      if (res.replacedCount > 0) {
        await saveBlock(projectId, {
          id: blk.id,
          title: blk.title,
          folder: blk.folder,
          tags: blk.tags,
          doc: res.doc,
        });
        replacedCount += res.replacedCount;
        affectedBlockIds.push(blk.id);
      }
    }
  }

  return { replacedCount, affectedDocIds, affectedBlockIds };
}
