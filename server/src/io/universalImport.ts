/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { ImportReport, ProjectMeta, SectionRole, TipTapNode } from '../types.js';
import {
  buildResolveContext,
  createBinderNode,
  createProject,
  loadBlocks,
  loadDoc,
  loadEntities,
  loadProject,
  saveDoc,
} from '../storage/projectStore.js';
import { countWords, emptyDoc, htmlToTipTap, tipTapToPlainText } from '../convert/tiptapHtml.js';
import { resolveBinary } from '../latex/compiler.js';
import { importTemplateJson } from '../latex/templates.js';
import { importScrivenerBundle } from './scrivenerImport.js';

const execFileAsync = promisify(execFile);

// Session whitelist mapping importToken -> set of real paths eligible for safe Trash move
const trashWhitelist = new Map<string, Set<string>>();

export function registerTrashWhitelist(token: string, paths: string[]): void {
  let set = trashWhitelist.get(token);
  if (!set) {
    set = new Set();
    trashWhitelist.set(token, set);
  }
  for (const p of paths) {
    set.add(path.resolve(p));
  }
}

export async function moveWhitelistedToTrash(
  importToken: string,
  requestedPaths: string[]
): Promise<{ trashed: Array<{ from: string; to: string }>; rejected: string[] }> {
  const allowed = trashWhitelist.get(importToken);
  if (!allowed) {
    throw new Error('Unknown or expired importToken — refusing to move files');
  }

  const trashDir = path.join(os.homedir(), '.Trash');
  await fs.mkdir(trashDir, { recursive: true });

  const trashed: Array<{ from: string; to: string }> = [];
  const rejected: string[] = [];

  for (const raw of requestedPaths) {
    const resolved = path.resolve(raw);
    if (!allowed.has(resolved)) {
      rejected.push(raw);
      continue;
    }

    const base = path.basename(resolved);
    let dest = path.join(trashDir, base);
    try {
      await fs.access(dest);
      dest = path.join(trashDir, `${base}-${Date.now()}`);
    } catch {
      // destination free
    }

    await fs.rename(resolved, dest);
    allowed.delete(resolved);
    trashed.push({ from: resolved, to: dest });
  }

  return { trashed, rejected };
}

async function convertDocumentFileToTipTap(filePath: string): Promise<{ doc: TipTapNode; warning?: string }> {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.txt') {
    const raw = await fs.readFile(filePath, 'utf-8');
    return { doc: emptyDoc(raw) };
  }

  if (ext === '.rtf') {
    try {
      const { stdout } = await execFileAsync('/usr/bin/textutil', ['-convert', 'html', '-stdout', filePath], {
        maxBuffer: 10 * 1024 * 1024,
      });
      if (stdout && stdout.trim().length > 0) {
        return { doc: htmlToTipTap(stdout) };
      }
    } catch {
      // fallback to pandoc
    }
    try {
      const pandoc = await resolveBinary('pandoc');
      const { stdout } = await execFileAsync(pandoc, ['-f', 'rtf', '-t', 'html', '--wrap=none', filePath], {
        maxBuffer: 10 * 1024 * 1024,
      });
      return { doc: htmlToTipTap(stdout) };
    } catch (err) {
      return { doc: emptyDoc(), warning: `RTF conversion failed for ${path.basename(filePath)}: ${String(err)}` };
    }
  }

  const formatMap: Record<string, string> = {
    '.docx': 'docx',
    '.odt': 'odt',
    '.epub': 'epub',
    '.tex': 'latex',
    '.latex': 'latex',
    '.md': 'markdown',
    '.markdown': 'markdown',
    '.html': 'html',
    '.htm': 'html',
  };

  const pandocFormat = formatMap[ext];
  if (!pandocFormat) {
    const raw = await fs.readFile(filePath, 'utf-8');
    return {
      doc: emptyDoc(raw),
      warning: `Unsupported extension ${ext}; imported as plain text.`,
    };
  }

  const pandoc = await resolveBinary('pandoc');
  const { stdout } = await execFileAsync(
    pandoc,
    ['-f', pandocFormat, '-t', 'html', '--wrap=none', filePath],
    { maxBuffer: 15 * 1024 * 1024 }
  );
  return { doc: htmlToTipTap(stdout) };
}

export function splitTipTapByHeadings(
  doc: TipTapNode,
  fallbackTitle: string
): Array<{ title: string; doc: TipTapNode }> {
  const blocks = doc.content ?? [];
  const headingLevels = blocks
    .filter((b) => b.type === 'heading')
    .map((b) => Math.max(1, Number(b.attrs?.level ?? 1)));

  if (headingLevels.length < 2) {
    return [{ title: fallbackTitle, doc }];
  }

  const minLevel = Math.min(...headingLevels);
  const topHeadingCount = headingLevels.filter((l) => l === minLevel).length;
  if (topHeadingCount < 2) {
    return [{ title: fallbackTitle, doc }];
  }

  const sections: Array<{ title: string; nodes: TipTapNode[] }> = [];
  let currentTitle = fallbackTitle;
  let currentNodes: TipTapNode[] = [];
  let seenHeading = false;

  for (const block of blocks) {
    if (block.type === 'heading' && Math.max(1, Number(block.attrs?.level ?? 1)) === minLevel) {
      if (currentNodes.length > 0 && (seenHeading || currentNodes.some((n) => tipTapToPlainText(n).trim()))) {
        sections.push({ title: currentTitle, nodes: currentNodes });
      }
      const headingText = tipTapToPlainText(block).replace(/\s+/g, ' ').trim();
      currentTitle = headingText || fallbackTitle;
      currentNodes = [];
      seenHeading = true;
    } else {
      currentNodes.push(block);
    }
  }

  if (currentNodes.length > 0 || seenHeading) {
    sections.push({ title: currentTitle, nodes: currentNodes });
  }

  return sections.length > 0
    ? sections.map((s) => ({
        title: s.title,
        doc: {
          type: 'doc',
          content: s.nodes.length > 0 ? s.nodes : [{ type: 'paragraph' }],
        },
      }))
    : [{ title: fallbackTitle, doc }];
}

async function tryParseTemplateJson(filePath: string): Promise<Record<string, unknown> | null> {
  const lower = filePath.toLowerCase();
  if (!lower.endsWith('.json')) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.name === 'string' &&
      (parsed.schemaVersion === 1 || lower.endsWith('.trithemius-template.json')) &&
      parsed.page &&
      parsed.typography
    ) {
      return parsed;
    }
  } catch {
    // not valid template JSON
  }
  return null;
}

function isBlankParagraph(node: TipTapNode): boolean {
  return node.type === 'paragraph' && (!node.content || node.content.length === 0);
}

export async function importPathsIntoProject(
  inputPaths: string[],
  options?: {
    targetProjectId?: string;
    parentFolderId?: string;
    afterNodeId?: string;
    beforeNodeId?: string;
    appendToDocId?: string;
    compileRole?: SectionRole;
    splitByHeading?: boolean;
    projectTitle?: string;
  }
): Promise<ImportReport> {
  if (inputPaths.length === 0) {
    throw new Error('At least one file or .scriv path is required');
  }

  const token = uuidv4();
  const resolvedPaths = inputPaths.map((p) => path.resolve(p.trim())).filter(Boolean);

  // Single .scriv bundle with no explicit positional insert delegates directly
  if (
    resolvedPaths.length === 1 &&
    !options?.afterNodeId &&
    !options?.beforeNodeId &&
    !options?.appendToDocId &&
    !options?.parentFolderId &&
    (resolvedPaths[0].toLowerCase().endsWith('.scriv') || resolvedPaths[0].toLowerCase().endsWith('.scriv.zip'))
  ) {
    const report = await importScrivenerBundle(resolvedPaths[0], {
      targetProjectId: options?.targetProjectId,
      importToken: token,
    });
    registerTrashWhitelist(token, report.sourcePaths);
    return report;
  }

  let cachedProject: ProjectMeta | null = options?.targetProjectId
    ? await loadProject(options.targetProjectId)
    : null;

  const ensureProject = async (fallbackTitle: string): Promise<ProjectMeta> => {
    if (cachedProject) return cachedProject;
    cachedProject = await createProject({
      title: options?.projectTitle?.trim() || fallbackTitle || 'Imported Project',
      withStarterDoc: false,
    });
    return cachedProject;
  };

  let ctxCache: ReturnType<typeof buildResolveContext> | null = null;
  const getResolveContext = async (projectId: string) => {
    if (ctxCache) return ctxCache;
    const entities = await loadEntities(projectId);
    const blocks = await loadBlocks(projectId);
    ctxCache = buildResolveContext(entities, blocks);
    return ctxCache;
  };

  let importedDocs = 0;
  let importedFolders = 0;
  let totalWords = 0;
  const warnings: string[] = [];
  const validSources: string[] = [];
  const createdNodeIds: string[] = [];
  const importedTemplates: Array<{ id: string; name: string }> = [];

  // Track positional insertion cursors so multiple items maintain exact order
  let rootCursorAfterId: string | undefined = options?.afterNodeId;
  let rootPendingBeforeId: string | undefined = options?.beforeNodeId;

  const placeTopLevelNode = async (
    projectId: string,
    payload: {
      title: string;
      type: 'folder' | 'doc';
      parentId?: string | null;
      doc?: TipTapNode;
      compileRole?: SectionRole;
    }
  ) => {
    let created;
    if (payload.parentId) {
      created = await createBinderNode(projectId, {
        title: payload.title,
        type: payload.type,
        parentId: payload.parentId,
        doc: payload.doc,
        compileRole: payload.compileRole,
      });
    } else if (rootCursorAfterId) {
      created = await createBinderNode(projectId, {
        title: payload.title,
        type: payload.type,
        afterNodeId: rootCursorAfterId,
        doc: payload.doc,
        compileRole: payload.compileRole,
      });
      rootCursorAfterId = created.node.id;
    } else if (rootPendingBeforeId) {
      created = await createBinderNode(projectId, {
        title: payload.title,
        type: payload.type,
        beforeNodeId: rootPendingBeforeId,
        doc: payload.doc,
        compileRole: payload.compileRole,
      });
      rootCursorAfterId = created.node.id;
      rootPendingBeforeId = undefined;
    } else {
      created = await createBinderNode(projectId, {
        title: payload.title,
        type: payload.type,
        parentId: options?.parentFolderId ?? null,
        doc: payload.doc,
        compileRole: payload.compileRole,
      });
    }
    createdNodeIds.push(created.node.id);
    return created.node;
  };

  const importSingleFile = async (filePath: string, parentId?: string) => {
    const templateObj = await tryParseTemplateJson(filePath);
    if (templateObj) {
      const tpl = await importTemplateJson(templateObj, options?.targetProjectId);
      importedTemplates.push({ id: tpl.id, name: tpl.name });
      return;
    }

    const firstBase = path.basename(filePath, path.extname(filePath));
    const project = await ensureProject(firstBase);
    const ctx = await getResolveContext(project.id);

    const { doc, warning } = await convertDocumentFileToTipTap(filePath);
    if (warning) warnings.push(warning);

    if (options?.appendToDocId && !parentId) {
      const existing = await loadDoc(project.id, options.appendToDocId);
      const existingBlocks = [...(existing.doc.content ?? [])];
      while (existingBlocks.length > 0 && isBlankParagraph(existingBlocks[existingBlocks.length - 1])) {
        existingBlocks.pop();
      }
      const newBlocks = (doc.content ?? []).filter((b) => !isBlankParagraph(b));
      const mergedBlocks = existingBlocks.concat(newBlocks);
      await saveDoc(project.id, {
        ...existing,
        doc: {
          type: 'doc',
          content: mergedBlocks.length > 0 ? mergedBlocks : [{ type: 'paragraph' }],
        },
        updatedAt: new Date().toISOString(),
      });
      totalWords += countWords(tipTapToPlainText(doc, ctx));
      importedDocs++;
      validSources.push(filePath);
      return;
    }

    const sections = options?.splitByHeading ? splitTipTapByHeadings(doc, firstBase) : [{ title: firstBase, doc }];
    for (const sec of sections) {
      totalWords += countWords(tipTapToPlainText(sec.doc, ctx));
      await placeTopLevelNode(project.id, {
        title: sec.title,
        type: 'doc',
        parentId,
        doc: sec.doc,
        compileRole: options?.compileRole,
      });
      importedDocs++;
    }
    validSources.push(filePath);
  };

  const importDirectoryRecursive = async (dirPath: string, parentId?: string) => {
    const dirName = path.basename(dirPath);
    const project = await ensureProject(dirName);
    const folderNode = await placeTopLevelNode(project.id, {
      title: dirName,
      type: 'folder',
      parentId,
    });
    importedFolders++;
    validSources.push(dirPath);

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const visible = entries
      .filter((e) => !e.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    for (const entry of visible) {
      const full = path.join(dirPath, entry.name);
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.scriv') || lower.endsWith('.scriv.zip')) {
        const sub = await importScrivenerBundle(full, { targetProjectId: project.id, importToken: token });
        importedDocs += sub.importedDocs;
        importedFolders += sub.importedFolders;
        totalWords += sub.wordCount;
        warnings.push(...sub.warnings);
        validSources.push(...sub.sourcePaths);
      } else if (entry.isDirectory()) {
        await importDirectoryRecursive(full, folderNode.id);
      } else if (entry.isFile()) {
        await importSingleFile(full, folderNode.id);
      }
    }
  };

  for (const p of resolvedPaths) {
    const lower = p.toLowerCase();
    if (lower.endsWith('.scriv') || lower.endsWith('.scriv.zip')) {
      const project = await ensureProject(path.basename(p, path.extname(p)));
      const sub = await importScrivenerBundle(p, { targetProjectId: project.id, importToken: token });
      importedDocs += sub.importedDocs;
      importedFolders += sub.importedFolders;
      totalWords += sub.wordCount;
      warnings.push(...sub.warnings);
      validSources.push(...sub.sourcePaths);
      continue;
    }

    const stat = await fs.stat(p);
    if (stat.isDirectory()) {
      await importDirectoryRecursive(p);
      continue;
    }

    if (stat.isFile()) {
      await importSingleFile(p);
    }
  }

  registerTrashWhitelist(token, validSources);

  return {
    projectId: cachedProject?.id ?? options?.targetProjectId ?? '',
    importedDocs,
    importedFolders,
    wordCount: totalWords,
    warnings,
    sourcePaths: validSources,
    importToken: token,
    createdNodeIds,
    importedTemplates,
  };
}
