import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { BinderNode, ContentBlock, ProjectMeta, TipTapNode } from '../types.js';
import { emptyDoc } from '../convert/tiptapHtml.js';
import { allZoneTrees, walkBinder } from './binderHelpers.js';
import { loadAllDocs, loadDoc, saveDoc } from './docStore.js';
import { atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';
import { loadProject, saveProject } from './projectMetaStore.js';

export async function loadBlocks(projectId: string): Promise<ContentBlock[]> {
  const dir = path.join(getProjectDir(projectId), 'blocks');
  const blocks: ContentBlock[] = [];
  try {
    const entries = await fs.readdir(dir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const b = await readJsonSafe<ContentBlock>(path.join(dir, f));
      if (b) blocks.push(b);
    }
  } catch {
    // empty
  }
  return blocks.sort((a, b) => a.title.localeCompare(b.title));
}

export async function loadBlock(projectId: string, blockId: string): Promise<ContentBlock | null> {
  if (!/^[a-zA-Z0-9_-]+$/.test(blockId)) return null;
  return readJsonSafe<ContentBlock>(path.join(getProjectDir(projectId), 'blocks', `${blockId}.json`));
}

export async function saveBlock(
  projectId: string,
  input: { id?: string; title: string; folder?: string; tags?: string[]; doc?: TipTapNode }
): Promise<ContentBlock> {
  const id = input.id && /^[a-zA-Z0-9_-]+$/.test(input.id) ? input.id : uuidv4();
  const existing = await loadBlock(projectId, id);
  const folderVal = input.folder !== undefined ? input.folder.trim() : existing?.folder ?? '';
  const block: ContentBlock = {
    id,
    title: input.title.trim() || existing?.title || 'Untitled Block',
    ...(folderVal ? { folder: folderVal } : {}),
    tags: input.tags ?? existing?.tags ?? [],
    doc: input.doc ?? existing?.doc ?? emptyDoc(),
    updatedAt: new Date().toISOString(),
  };
  await atomicWriteJson(path.join(getProjectDir(projectId), 'blocks', `${id}.json`), block);
  return block;
}

function stripBlockRefsFromTipTap(
  node: TipTapNode,
  targetIds: Set<string>
): { doc: TipTapNode; removedCount: number } {
  const cloned: TipTapNode = { ...node };
  let removedCount = 0;

  if (Array.isArray(cloned.content)) {
    const nextContent: TipTapNode[] = [];
    for (const child of cloned.content) {
      if (
        child.type === 'blockRef' &&
        typeof child.attrs?.blockId === 'string' &&
        targetIds.has(child.attrs.blockId)
      ) {
        removedCount++;
        continue;
      }
      const cleaned = stripBlockRefsFromTipTap(child, targetIds);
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

export interface DeleteBlockResult {
  removedInstances: number;
  updatedDocIds: string[];
  updatedBlockIds: string[];
}

export async function deleteBlock(projectId: string, blockId: string): Promise<DeleteBlockResult> {
  if (!/^[a-zA-Z0-9_-]+$/.test(blockId)) {
    return { removedInstances: 0, updatedDocIds: [], updatedBlockIds: [] };
  }
  await fs.rm(path.join(getProjectDir(projectId), 'blocks', `${blockId}.json`), { force: true });

  const targetIds = new Set<string>([blockId]);
  let removedInstances = 0;
  const updatedDocIds: string[] = [];
  const updatedBlockIds: string[] = [];

  const allDocs = await loadAllDocs(projectId);
  for (const docData of allDocs.values()) {
    const { doc: cleanedDoc, removedCount } = stripBlockRefsFromTipTap(docData.doc, targetIds);
    if (removedCount > 0) {
      await saveDoc(projectId, { ...docData, doc: cleanedDoc });
      updatedDocIds.push(docData.id);
      removedInstances += removedCount;
    }
  }

  const remainingBlocks = await loadBlocks(projectId);
  const blocksDir = path.join(getProjectDir(projectId), 'blocks');
  for (const blk of remainingBlocks) {
    const { doc: cleanedDoc, removedCount } = stripBlockRefsFromTipTap(blk.doc, targetIds);
    if (removedCount > 0) {
      const updatedBlock: ContentBlock = {
        ...blk,
        doc: cleanedDoc,
        updatedAt: new Date().toISOString(),
      };
      await atomicWriteJson(path.join(blocksDir, `${blk.id}.json`), updatedBlock);
      updatedBlockIds.push(blk.id);
      removedInstances += removedCount;
    }
  }

  if (updatedDocIds.length > 0) {
    try {
      const project = await loadProject(projectId);
      await saveProject(project);
    } catch {
      // Ignore if synthetic directory lacks project.json
    }
  }

  return { removedInstances, updatedDocIds, updatedBlockIds };
}

export interface BlocksExportBundle {
  schemaVersion: 1;
  kind: 'trithemius-blocks';
  exportedAt: string;
  projectTitle: string;
  blocks: ContentBlock[];
}

export type BlocksImportMode = 'append' | 'replace';

export interface BlocksImportResult {
  mode: BlocksImportMode;
  importedCount: number;
  replacedCount: number;
  remappedIds: Record<string, string>;
  blocks: ContentBlock[];
}

function sanitizeJsonFileSlug(raw: string, fallback = 'trithemius'): string {
  const cleaned = raw
    .replace(/[/:*?"<>|\\]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim();
  return cleaned || fallback;
}

function remapBlockRefIds(node: TipTapNode, idMap: Record<string, string>): TipTapNode {
  const cloned: TipTapNode = { ...node };
  if (cloned.attrs) {
    cloned.attrs = { ...cloned.attrs };
    if (cloned.type === 'blockRef' && typeof cloned.attrs.blockId === 'string') {
      const remapped = idMap[cloned.attrs.blockId];
      if (remapped) {
        cloned.attrs.blockId = remapped;
      }
    }
  }
  if (Array.isArray(cloned.content)) {
    cloned.content = cloned.content.map((child) => remapBlockRefIds(child, idMap));
  }
  return cloned;
}

export async function exportBlocksJson(
  projectId: string,
  opts?: { blockId?: string; folder?: string }
): Promise<{ json: string; fileName: string; count: number }> {
  const project = await loadProject(projectId);
  const allBlocks = await loadBlocks(projectId);
  const displayTitle = project.settings.bookMeta?.bookTitle?.trim() || project.title;

  let selected: ContentBlock[];
  let fileName: string;
  const projectSlug = sanitizeJsonFileSlug(displayTitle, 'trithemius');

  if (opts?.blockId) {
    const match = allBlocks.find((b) => b.id === opts.blockId);
    if (!match) {
      throw new Error(`Block not found: ${opts.blockId}`);
    }
    selected = [match];
    fileName = `${sanitizeJsonFileSlug(match.title, 'block')}-block.json`;
  } else if (opts?.folder?.trim()) {
    const targetFolder = opts.folder.trim();
    selected = allBlocks.filter((b) => (b.folder?.trim() || 'General') === targetFolder);
    fileName = `${projectSlug}-${sanitizeJsonFileSlug(targetFolder, 'folder')}-blocks.json`;
  } else {
    selected = allBlocks;
    fileName = `${projectSlug}-blocks.json`;
  }

  const bundle: BlocksExportBundle = {
    schemaVersion: 1,
    kind: 'trithemius-blocks',
    exportedAt: new Date().toISOString(),
    projectTitle: displayTitle,
    blocks: selected,
  };

  return {
    json: JSON.stringify(bundle, null, 2),
    fileName,
    count: selected.length,
  };
}

export async function importBlocksJson(
  projectId: string,
  raw: string | unknown,
  mode: BlocksImportMode = 'append'
): Promise<BlocksImportResult> {
  if (mode !== 'append' && mode !== 'replace') {
    throw new Error('Import mode must be "append" or "replace"');
  }
  await loadProject(projectId);

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Invalid JSON file');
    }
  }

  let rawItems: unknown[];
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Array.isArray((parsed as { blocks?: unknown[] }).blocks)
  ) {
    rawItems = (parsed as { blocks: unknown[] }).blocks;
  } else if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    (typeof (parsed as { title?: unknown }).title === 'string' ||
      (parsed as { doc?: { type?: unknown } }).doc?.type === 'doc')
  ) {
    rawItems = [parsed];
  } else {
    throw new Error('JSON must be a blocks export bundle, an array of blocks, or a single block object');
  }

  if (rawItems.length === 0) {
    throw new Error('JSON file contains no blocks to import');
  }

  const existingBlocks = await loadBlocks(projectId);
  const usedIds = new Set<string>(mode === 'append' ? existingBlocks.map((b) => b.id) : []);
  const remappedIds: Record<string, string> = {};
  const now = new Date().toISOString();
  const prepared: ContentBlock[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Each block entry must be an object');
    }
    const obj = item as Record<string, unknown>;
    const rawId =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(obj.id.trim()) ? obj.id.trim() : '';

    let finalId: string;
    if (rawId && !usedIds.has(rawId)) {
      finalId = rawId;
    } else {
      finalId = uuidv4();
      if (rawId && !remappedIds[rawId]) {
        remappedIds[rawId] = finalId;
      }
    }
    usedIds.add(finalId);

    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Untitled Block';
    const folder = typeof obj.folder === 'string' && obj.folder.trim() ? obj.folder.trim() : undefined;
    const tags = Array.isArray(obj.tags)
      ? obj.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const rawDoc = obj.doc;
    let doc: TipTapNode;
    if (
      rawDoc &&
      typeof rawDoc === 'object' &&
      !Array.isArray(rawDoc) &&
      (rawDoc as { type?: unknown }).type === 'doc'
    ) {
      doc = JSON.parse(JSON.stringify(rawDoc)) as TipTapNode;
    } else {
      doc = emptyDoc();
    }

    prepared.push({
      id: finalId,
      title,
      ...(folder ? { folder } : {}),
      tags,
      doc,
      updatedAt: now,
    });
  }

  if (Object.keys(remappedIds).length > 0) {
    for (const blk of prepared) {
      blk.doc = remapBlockRefIds(blk.doc, remappedIds);
    }
  }

  const blocksDir = path.join(getProjectDir(projectId), 'blocks');
  await fs.mkdir(blocksDir, { recursive: true });

  let replacedCount = 0;
  if (mode === 'replace') {
    const entries = await fs.readdir(blocksDir);
    for (const f of entries) {
      if (f.endsWith('.json')) {
        await fs.rm(path.join(blocksDir, f), { force: true });
      }
    }
    replacedCount = existingBlocks.length;
  }

  for (const blk of prepared) {
    await atomicWriteJson(path.join(blocksDir, `${blk.id}.json`), blk);
  }

  return {
    mode,
    importedCount: prepared.length,
    replacedCount,
    remappedIds,
    blocks: await loadBlocks(projectId),
  };
}

export async function convertBinderNodeToBlock(
  projectId: string,
  nodeId: string,
  options?: { folder?: string; replaceInPreviousDoc?: boolean }
): Promise<{ project: ProjectMeta; block: ContentBlock; insertedIntoDocId: string | null }> {
  const project = await loadProject(projectId);
  const flatDocs: BinderNode[] = [];
  for (const { nodes } of allZoneTrees(project)) {
    walkBinder(nodes, (node) => {
      if (node.type === 'doc' || node.id === nodeId) {
        flatDocs.push(node);
      }
    });
  }

  const targetIdx = flatDocs.findIndex((n) => n.id === nodeId);
  if (targetIdx < 0) {
    throw new Error(`Node not found in binder: ${nodeId}`);
  }
  const targetNode = flatDocs[targetIdx];

  let prevDocNode: BinderNode | null = null;
  if (options?.replaceInPreviousDoc !== false) {
    for (let i = targetIdx - 1; i >= 0; i--) {
      if (flatDocs[i].type === 'doc' && flatDocs[i].id !== nodeId) {
        prevDocNode = flatDocs[i];
        break;
      }
    }
  }

  const docData = await loadDoc(projectId, nodeId);
  const block = await saveBlock(projectId, {
    title: targetNode.title,
    folder: options?.folder,
    doc: docData.doc,
  });

  let insertedIntoDocId: string | null = null;
  if (prevDocNode) {
    const prevData = await loadDoc(projectId, prevDocNode.id);
    const content = [...(prevData.doc.content ?? [])];
    const isSingleEmptyPara =
      content.length === 1 && content[0].type === 'paragraph' && (!content[0].content || content[0].content.length === 0);
    const nextContent = isSingleEmptyPara
      ? [{ type: 'blockRef', attrs: { blockId: block.id } }]
      : [...content, { type: 'blockRef', attrs: { blockId: block.id } }];
    await saveDoc(projectId, {
      ...prevData,
      doc: { type: 'doc', content: nextContent },
    });
    insertedIntoDocId = prevDocNode.id;
  }

  for (const { nodes } of allZoneTrees(project)) {
    let removed = false;
    walkBinder(nodes, (node, parentList, index) => {
      if (node.id === nodeId) {
        parentList.splice(index, 1);
        removed = true;
        return true;
      }
    });
    if (removed) break;
  }
  const savedProject = await saveProject(project);
  return { project: savedProject, block, insertedIntoDocId };
}
