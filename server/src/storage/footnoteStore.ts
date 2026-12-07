/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  BinderNode,
  ContentBlock,
  Footnote,
  FootnoteLocation,
  FootnoteNumberingMode,
  TemplateDetail,
  TipTapNode,
} from '../types.js';
import { emptyDoc } from '../convert/tiptapHtml.js';
import { resolveNodeRole } from '../latex/sectionRoles.js';
import { loadTemplate } from '../latex/templates.js';
import { loadBlocks } from './blockStore.js';
import { loadAllDocs, saveDoc } from './docStore.js';
import { atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';
import { loadProject, saveProject } from './projectMetaStore.js';

export async function loadFootnotes(projectId: string): Promise<Footnote[]> {
  const dir = path.join(getProjectDir(projectId), 'footnotes');
  const footnotes: Footnote[] = [];
  try {
    const entries = await fs.readdir(dir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const fn = await readJsonSafe<Footnote>(path.join(dir, f));
      if (fn) footnotes.push(fn);
    }
  } catch {
    // empty footnotes dir
  }
  return footnotes;
}

export async function loadFootnote(projectId: string, footnoteId: string): Promise<Footnote | null> {
  if (!/^[a-zA-Z0-9_-]+$/.test(footnoteId)) return null;
  return readJsonSafe<Footnote>(path.join(getProjectDir(projectId), 'footnotes', `${footnoteId}.json`));
}

export async function saveFootnote(
  projectId: string,
  input: { id?: string; anchorText?: string; doc?: TipTapNode }
): Promise<Footnote> {
  const id = input.id && /^[a-zA-Z0-9_-]+$/.test(input.id) ? input.id : uuidv4();
  const existing = await loadFootnote(projectId, id);
  const anchorText = input.anchorText !== undefined ? input.anchorText.trim() : existing?.anchorText ?? '';
  const fn: Footnote = {
    id,
    anchorText,
    doc: input.doc ?? existing?.doc ?? emptyDoc(),
    updatedAt: new Date().toISOString(),
  };
  await atomicWriteJson(path.join(getProjectDir(projectId), 'footnotes', `${id}.json`), fn);
  return fn;
}

export function stripFootnoteFromTipTap(
  node: TipTapNode,
  targetId: string
): { doc: TipTapNode; removedCount: number } {
  const cloned: TipTapNode = { ...node };
  let removedCount = 0;

  if (Array.isArray(cloned.marks) && cloned.marks.length > 0) {
    const nextMarks = cloned.marks.filter(
      (m) => !(m.type === 'footnoteAnchor' && String(m.attrs?.footnoteId ?? '') === targetId)
    );
    if (nextMarks.length !== cloned.marks.length) {
      removedCount += cloned.marks.length - nextMarks.length;
      if (nextMarks.length > 0) {
        cloned.marks = nextMarks;
      } else {
        delete cloned.marks;
      }
    }
  }

  if (Array.isArray(cloned.content)) {
    const nextContent: TipTapNode[] = [];
    for (const child of cloned.content) {
      if (child.type === 'footnoteRef' && String(child.attrs?.footnoteId ?? '') === targetId) {
        removedCount++;
        continue;
      }
      const cleaned = stripFootnoteFromTipTap(child, targetId);
      removedCount += cleaned.removedCount;
      nextContent.push(cleaned.doc);
    }
    if (
      nextContent.length === 0 &&
      (cloned.type === 'doc' || cloned.type === 'blockquote' || cloned.type === 'listItem')
    ) {
      nextContent.push({ type: 'paragraph' });
    }
    cloned.content = nextContent;
  }

  return { doc: cloned, removedCount };
}

export interface DeleteFootnoteResult {
  removedMarkers: number;
  updatedDocIds: string[];
  updatedBlockIds: string[];
}

export async function deleteFootnote(
  projectId: string,
  footnoteId: string
): Promise<DeleteFootnoteResult> {
  if (!/^[a-zA-Z0-9_-]+$/.test(footnoteId)) {
    return { removedMarkers: 0, updatedDocIds: [], updatedBlockIds: [] };
  }
  await fs.rm(path.join(getProjectDir(projectId), 'footnotes', `${footnoteId}.json`), { force: true });

  let removedMarkers = 0;
  const updatedDocIds: string[] = [];
  const updatedBlockIds: string[] = [];

  const allDocs = await loadAllDocs(projectId);
  for (const docData of allDocs.values()) {
    const { doc: cleanedDoc, removedCount } = stripFootnoteFromTipTap(docData.doc, footnoteId);
    if (removedCount > 0) {
      await saveDoc(projectId, { ...docData, doc: cleanedDoc });
      updatedDocIds.push(docData.id);
      removedMarkers += removedCount;
    }
  }

  const allBlocks = await loadBlocks(projectId);
  const blocksDir = path.join(getProjectDir(projectId), 'blocks');
  for (const blk of allBlocks) {
    const { doc: cleanedDoc, removedCount } = stripFootnoteFromTipTap(blk.doc, footnoteId);
    if (removedCount > 0) {
      const updatedBlock: ContentBlock = {
        ...blk,
        doc: cleanedDoc,
        updatedAt: new Date().toISOString(),
      };
      await atomicWriteJson(path.join(blocksDir, `${blk.id}.json`), updatedBlock);
      updatedBlockIds.push(blk.id);
      removedMarkers += removedCount;
    }
  }

  if (updatedDocIds.length > 0) {
    try {
      const project = await loadProject(projectId);
      await saveProject(project);
    } catch {
      // ignore if directory lacks project.json
    }
  }

  return { removedMarkers, updatedDocIds, updatedBlockIds };
}

function collectFootnoteIdsInOrder(
  node: TipTapNode,
  blockMap: Map<string, ContentBlock>,
  visited = new Set<string>()
): string[] {
  const out: string[] = [];
  const walk = (n: TipTapNode, seenBlocks: Set<string>) => {
    if (n.type === 'footnoteRef' && n.attrs?.footnoteId) {
      out.push(String(n.attrs.footnoteId));
      return;
    }
    if (n.type === 'blockRef' && n.attrs?.blockId) {
      const bid = String(n.attrs.blockId);
      if (seenBlocks.has(bid)) return;
      const blk = blockMap.get(bid);
      if (!blk) return;
      const nextSeen = new Set(seenBlocks);
      nextSeen.add(bid);
      walk(blk.doc, nextSeen);
      return;
    }
    for (const child of n.content ?? []) {
      walk(child, seenBlocks);
    }
  };
  walk(node, visited);
  return out;
}

export async function computeFootnoteLocations(projectId: string): Promise<FootnoteLocation[]> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const blocks = await loadBlocks(projectId);
  const footnotes = await loadFootnotes(projectId);
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const footnoteSet = new Set(footnotes.map((f) => f.id));

  let template: TemplateDetail | undefined;
  try {
    const loaded = await loadTemplate(project.settings.defaultTemplateId || 'classic-book', projectId);
    template = loaded.detail;
  } catch {
    template = undefined;
  }

  const mode: FootnoteNumberingMode =
    project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous';

  const locations: FootnoteLocation[] = [];
  const recordedIds = new Set<string>();
  let chapterIndex = 0;
  let lastResetChapter = -1;
  let counter = 0;

  const isChapterNode = (node: BinderNode, depth: number): boolean => {
    if (template) {
      return resolveNodeRole(node, depth, template) === 'chapter';
    }
    if (node.compileRole && node.compileRole !== 'auto') {
      return node.compileRole === 'chapter';
    }
    return depth === 0;
  };

  const scanNode = (node: BinderNode, trail: string[], currentChapter: number) => {
    if (node.type === 'doc') {
      const docData = docs.get(node.id);
      if (docData) {
        const refIds = collectFootnoteIdsInOrder(docData.doc, blockMap);
        for (const fnId of refIds) {
          if (!footnoteSet.has(fnId) || recordedIds.has(fnId)) continue;
          if (mode === 'per-chapter' && currentChapter !== lastResetChapter) {
            counter = 0;
            lastResetChapter = currentChapter;
          }
          counter++;
          recordedIds.add(fnId);
          locations.push({
            footnoteId: fnId,
            number: counter,
            docId: node.id,
            docTitle: node.title,
            docPath: trail.join(' > '),
            chapterIndex: currentChapter,
          });
        }
      }
    }
  };

  const walkFrontOrBack = (nodes: BinderNode[], trailPrefix: string[], chapIdx: number) => {
    for (const node of nodes) {
      const nextTrail = [...trailPrefix, node.title];
      scanNode(node, nextTrail, chapIdx);
      if (node.children?.length) {
        walkFrontOrBack(node.children, nextTrail, chapIdx);
      }
    }
  };

  const walkBinderTree = (nodes: BinderNode[], depth: number, trail: string[]) => {
    for (const node of nodes) {
      if (isChapterNode(node, depth)) {
        chapterIndex++;
      }
      const nextTrail = [...trail, node.title];
      scanNode(node, nextTrail, chapterIndex);
      if (node.children?.length) {
        walkBinderTree(node.children, depth + 1, nextTrail);
      }
    }
  };

  walkFrontOrBack(project.frontMatter ?? [], ['Front Matter'], 0);
  walkBinderTree(project.binder, 0, []);
  if ((project.backMatter ?? []).length > 0) {
    chapterIndex++;
    walkFrontOrBack(project.backMatter ?? [], ['Back Matter'], chapterIndex);
  }

  return locations;
}
