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
  CommentColor,
  CommentLocation,
  EditorialComment,
  TipTapNode,
} from '../types.js';
import { loadBlocks, saveBlock } from './blockStore.js';
import { loadAllDocs, saveDoc } from './docStore.js';
import { atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';
import { loadProject } from './projectMetaStore.js';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_COLORS = new Set<CommentColor>(['amber', 'blue', 'rose', 'green']);

export async function loadComments(projectId: string): Promise<EditorialComment[]> {
  const dir = path.join(getProjectDir(projectId), 'comments');
  const comments: EditorialComment[] = [];
  try {
    const entries = await fs.readdir(dir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const c = await readJsonSafe<EditorialComment>(path.join(dir, f));
      if (c) comments.push(c);
    }
  } catch {
    // empty comments dir
  }
  return comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function loadComment(
  projectId: string,
  commentId: string
): Promise<EditorialComment | null> {
  if (!SAFE_ID_RE.test(commentId)) return null;
  return readJsonSafe<EditorialComment>(
    path.join(getProjectDir(projectId), 'comments', `${commentId}.json`)
  );
}

export async function saveComment(
  projectId: string,
  input: {
    id?: string;
    anchorText?: string;
    body?: string;
    resolved?: boolean;
    color?: CommentColor;
  }
): Promise<EditorialComment> {
  const id = input.id && SAFE_ID_RE.test(input.id) ? input.id : uuidv4();
  const existing = await loadComment(projectId, id);
  const now = new Date().toISOString();
  const color: CommentColor =
    input.color && VALID_COLORS.has(input.color)
      ? input.color
      : existing?.color && VALID_COLORS.has(existing.color)
      ? existing.color
      : 'amber';

  const comment: EditorialComment = {
    id,
    anchorText:
      input.anchorText !== undefined ? input.anchorText.trim() : existing?.anchorText ?? '',
    body: input.body !== undefined ? input.body : existing?.body ?? '',
    resolved:
      typeof input.resolved === 'boolean' ? input.resolved : existing?.resolved ?? false,
    color,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await atomicWriteJson(
    path.join(getProjectDir(projectId), 'comments', `${id}.json`),
    comment
  );
  return comment;
}

export function stripCommentFromTipTap(
  node: TipTapNode,
  targetId: string
): { doc: TipTapNode; removedCount: number } {
  const cloned: TipTapNode = { ...node };
  let removedCount = 0;

  if (Array.isArray(cloned.marks) && cloned.marks.length > 0) {
    const nextMarks = cloned.marks.filter(
      (m) => !(m.type === 'commentAnchor' && String(m.attrs?.commentId ?? '') === targetId)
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
    cloned.content = cloned.content.map((child) => {
      const cleaned = stripCommentFromTipTap(child, targetId);
      removedCount += cleaned.removedCount;
      return cleaned.doc;
    });
  }

  return { doc: cloned, removedCount };
}

export interface DeleteCommentResult {
  removedMarkers: number;
  updatedDocIds: string[];
  updatedBlockIds: string[];
}

export async function deleteComment(
  projectId: string,
  commentId: string
): Promise<DeleteCommentResult> {
  if (!SAFE_ID_RE.test(commentId)) {
    throw new Error(`Invalid commentId: ${commentId}`);
  }
  const filePath = path.join(getProjectDir(projectId), 'comments', `${commentId}.json`);
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore missing file
  }

  const docs = await loadAllDocs(projectId);
  const blocks = await loadBlocks(projectId);
  let removedMarkers = 0;
  const updatedDocIds: string[] = [];
  const updatedBlockIds: string[] = [];

  for (const [docId, docData] of docs.entries()) {
    const cleaned = stripCommentFromTipTap(docData.doc, commentId);
    if (cleaned.removedCount > 0) {
      removedMarkers += cleaned.removedCount;
      await saveDoc(projectId, { ...docData, doc: cleaned.doc });
      updatedDocIds.push(docId);
    }
  }

  for (const blk of blocks) {
    const cleaned = stripCommentFromTipTap(blk.doc, commentId);
    if (cleaned.removedCount > 0) {
      removedMarkers += cleaned.removedCount;
      await saveBlock(projectId, {
        id: blk.id,
        title: blk.title,
        folder: blk.folder,
        tags: blk.tags,
        doc: cleaned.doc,
      });
      updatedBlockIds.push(blk.id);
    }
  }

  return { removedMarkers, updatedDocIds, updatedBlockIds };
}

function collectCommentIdsFromTipTap(node: TipTapNode, out: string[]): void {
  if (Array.isArray(node.marks)) {
    for (const m of node.marks) {
      if (m.type === 'commentAnchor' && m.attrs?.commentId) {
        out.push(String(m.attrs.commentId));
      }
    }
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectCommentIdsFromTipTap(child, out);
    }
  }
}

export async function computeCommentLocations(projectId: string): Promise<CommentLocation[]> {
  const [project, docs, blocks] = await Promise.all([
    loadProject(projectId),
    loadAllDocs(projectId),
    loadBlocks(projectId),
  ]);
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const locations: CommentLocation[] = [];
  const seen = new Set<string>();

  const scanTipTap = (
    node: TipTapNode,
    docId: string,
    docTitle: string,
    docPath: string,
    visitedBlocks: Set<string>
  ) => {
    if (Array.isArray(node.marks)) {
      for (const m of node.marks) {
        if (m.type === 'commentAnchor' && m.attrs?.commentId) {
          const cid = String(m.attrs.commentId);
          if (!seen.has(cid)) {
            seen.add(cid);
            locations.push({ commentId: cid, docId, docTitle, docPath });
          }
        }
      }
    }
    if (node.type === 'blockRef' && node.attrs?.blockId) {
      const bid = String(node.attrs.blockId);
      if (!visitedBlocks.has(bid)) {
        const blk = blockMap.get(bid);
        if (blk) {
          const nextVisited = new Set(visitedBlocks);
          nextVisited.add(bid);
          scanTipTap(blk.doc, docId, docTitle, docPath, nextVisited);
        }
      }
      return;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        scanTipTap(child, docId, docTitle, docPath, visitedBlocks);
      }
    }
  };

  const walk = (nodes: BinderNode[], trail: string[]) => {
    for (const node of nodes) {
      const nextTrail = [...trail, node.title];
      if (node.type === 'doc') {
        const docData = docs.get(node.id);
        if (docData) {
          scanTipTap(docData.doc, node.id, node.title, nextTrail.join(' › '), new Set());
        }
      }
      if (node.children?.length) {
        walk(node.children, nextTrail);
      }
    }
  };

  walk(project.frontMatter ?? [], ['Front Matter']);
  walk(project.binder, []);
  walk(project.backMatter ?? [], ['Back Matter']);

  // Also preserve unused-export check helper if referenced elsewhere
  void collectCommentIdsFromTipTap;

  return locations;
}
