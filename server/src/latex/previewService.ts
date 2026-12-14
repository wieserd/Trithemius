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
import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  Footnote,
  ProjectMeta,
  PublishingTemplate,
  TemplateDetail,
} from '../types.js';
import { compileLatexToPdf, resolveBinary } from './compiler.js';
import { projectNeedsIndex, projectNeedsToc, resolveNodeRole } from './sectionRoles.js';
import { serializeProjectToLatex } from './serializer.js';
import { generateMainTexFromTemplate, normalizePublishingTemplate } from './templateRenderer.js';
import { loadTemplate } from './templates.js';
import {
  collectDocImageAssets,
  collectEntityPortraitAssets,
  getBookAssetPath,
} from '../storage/projectStore.js';
import { compileHtmlToPdfNative, serializeProjectToPrintHtml } from '../print/htmlPrintEngine.js';

const execFileAsync = promisify(execFile);

const MAX_PREVIEWS = 8;

interface PreviewCacheEntry {
  id: string;
  dir: string;
  pdfPath: string;
  pageCount: number;
  widthPt: number;
  heightPt: number;
  inFlightPages: Map<number, Promise<Buffer>>;
}

export interface PdfPreviewResult {
  previewId: string;
  pageCount: number;
  widthPt: number;
  heightPt: number;
  compiledAt: string;
  scope: 'chapter' | 'full';
  templateMeta: {
    name: string;
    width: number;
    height: number;
    unit: 'mm' | 'in';
    bleed: number;
    twoSided: boolean;
    margins: {
      inner: number;
      outer: number;
      top: number;
      bottom: number;
    };
  };
}

const previewCache = new Map<string, PreviewCacheEntry>();

function touchEntry(id: string): PreviewCacheEntry | undefined {
  const entry = previewCache.get(id);
  if (!entry) return undefined;
  previewCache.delete(id);
  previewCache.set(id, entry);
  return entry;
}

async function evictOldestIfNeeded(): Promise<void> {
  while (previewCache.size >= MAX_PREVIEWS) {
    const oldestKey = previewCache.keys().next().value;
    if (!oldestKey) break;
    const entry = previewCache.get(oldestKey);
    previewCache.delete(oldestKey);
    if (entry) {
      await fs.rm(entry.dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export async function cleanupAllPreviews(): Promise<void> {
  const entries = Array.from(previewCache.values());
  previewCache.clear();
  await Promise.all(entries.map((e) => fs.rm(e.dir, { recursive: true, force: true }).catch(() => {})));
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => {
    void cleanupAllPreviews();
  });
}

function containsNodeInList(nodes: BinderNode[] | undefined, targetId: string): boolean {
  if (!nodes) return false;
  for (const n of nodes) {
    if (n.id === targetId) return true;
    if (n.children && containsNodeInList(n.children, targetId)) return true;
  }
  return false;
}

export function filterBinderForChapter(
  binder: BinderNode[],
  activeNodeId: string,
  template: TemplateDetail
): BinderNode[] {
  const idx = binder.findIndex(
    (n) => n.id === activeNodeId || containsNodeInList(n.children, activeNodeId)
  );
  if (idx < 0) return binder;

  const target = binder[idx];
  if (target.type === 'doc' && resolveNodeRole(target, 0, template) === 'continuation') {
    let start = idx;
    while (
      start > 0 &&
      binder[start].type === 'doc' &&
      resolveNodeRole(binder[start], 0, template) === 'continuation'
    ) {
      start--;
    }
    let end = idx;
    while (
      end + 1 < binder.length &&
      binder[end + 1].type === 'doc' &&
      resolveNodeRole(binder[end + 1], 0, template) === 'continuation'
    ) {
      end++;
    }
    return binder.slice(start, end + 1);
  }

  return [target];
}

async function readPdfDimensions(pdfPath: string): Promise<{
  pageCount: number;
  widthPt: number;
  heightPt: number;
}> {
  const pdfinfo = await resolveBinary('pdfinfo');
  const { stdout } = await execFileAsync(pdfinfo, [pdfPath], { maxBuffer: 1024 * 1024 });
  const pagesMatch = stdout.match(/^Pages:\s+(\d+)/m);
  const sizeMatch = stdout.match(/^Page size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/m);
  const pageCount = pagesMatch ? Math.max(1, Number(pagesMatch[1])) : 1;
  const widthPt = sizeMatch ? Number(sizeMatch[1]) : 432;
  const heightPt = sizeMatch ? Number(sizeMatch[2]) : 648;
  return { pageCount, widthPt, heightPt };
}

export async function createPdfPreview(params: {
  project: ProjectMeta;
  docs: Map<string, DocumentData>;
  entities: Entity[];
  blocks: ContentBlock[];
  footnotes?: Footnote[];
  templateId?: string;
  templateOverride?: Partial<PublishingTemplate>;
  scope: 'chapter' | 'full';
  activeNodeId?: string;
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  includeIndex?: boolean;
  date?: string;
}): Promise<PdfPreviewResult> {
  let detail: TemplateDetail;
  let templateDir: string | undefined;

  const tplId = params.templateId || params.project.settings.defaultTemplateId || 'kdp-paperback-6x9';
  try {
    const loaded = await loadTemplate(tplId, params.project.id);
    detail = loaded.detail;
    templateDir = loaded.dir;
  } catch {
    const fallback = normalizePublishingTemplate({ id: tplId, name: tplId });
    detail = {
      ...fallback,
      engine: fallback.advanced.engine,
      topLevelHeading: fallback.chapters.topLevelHeading,
      mainTex: generateMainTexFromTemplate(fallback),
      assets: [],
    };
  }

  if (params.templateOverride) {
    const normalized = normalizePublishingTemplate(params.templateOverride);
    detail = {
      ...normalized,
      engine: normalized.advanced.engine,
      topLevelHeading: normalized.chapters.topLevelHeading,
      mainTex: generateMainTexFromTemplate(normalized),
      assets: detail.assets,
    };
  }

  let scopedProject: ProjectMeta = params.project;
  if (params.scope === 'chapter' && params.activeNodeId) {
    const inFront = (params.project.frontMatter ?? []).find(
      (n) => n.id === params.activeNodeId || containsNodeInList(n.children, params.activeNodeId!)
    );
    const inBack = (params.project.backMatter ?? []).find(
      (n) => n.id === params.activeNodeId || containsNodeInList(n.children, params.activeNodeId!)
    );
    if (inFront) {
      scopedProject = { ...params.project, frontMatter: [inFront], binder: [], backMatter: [] };
    } else if (inBack) {
      scopedProject = { ...params.project, frontMatter: [], binder: [], backMatter: [inBack] };
    } else {
      const scopedBinder = filterBinderForChapter(params.project.binder, params.activeNodeId, detail);
      scopedProject = { ...params.project, frontMatter: [], binder: scopedBinder, backMatter: [] };
    }
  }

  const includeToc = params.scope === 'full' && Boolean(params.includeToc);
  const includeCastList = params.scope === 'full' && Boolean(params.includeCastList);
  const includeGlossary = params.scope === 'full' && Boolean(params.includeGlossary);
  const includeIndex = params.scope === 'full' && Boolean(params.includeIndex);

  const extraAssets: Array<{ fileName: string; sourcePath: string }> = [
    ...collectEntityPortraitAssets(params.project.id, params.entities),
    ...collectDocImageAssets(params.project.id, params.docs, params.blocks),
  ];
  const titleImg = params.project.settings.bookMeta?.titleImageFile;
  if (titleImg) {
    extraAssets.push({
      fileName: titleImg,
      sourcePath: getBookAssetPath(params.project.id, titleImg),
    });
  }

  let pdfBuffer: Buffer;
  if (detail.renderMode === 'html') {
    const html = serializeProjectToPrintHtml(
      scopedProject,
      params.docs,
      params.entities,
      params.blocks,
      detail,
      {
        includeToc,
        includeCastList,
        includeGlossary,
        date: params.date,
      },
      params.footnotes ?? []
    );
    const compiled = await compileHtmlToPdfNative(html, detail, templateDir, extraAssets);
    pdfBuffer = compiled.pdfBuffer;
  } else {
    const tex = serializeProjectToLatex(
      scopedProject,
      params.docs,
      params.entities,
      params.blocks,
      detail,
      {
        includeToc,
        includeCastList,
        includeGlossary,
        includeIndex,
        date: params.date,
      },
      params.footnotes ?? []
    );

    const needsMultiPass =
      projectNeedsToc(scopedProject, includeToc) || projectNeedsIndex(scopedProject, params.entities, includeIndex);
    const compiled = await compileLatexToPdf(tex, detail.engine, templateDir, {
      passes: params.scope === 'chapter' && !needsMultiPass ? 1 : 2,
      extraAssets,
    });
    pdfBuffer = compiled.pdfBuffer;
  }

  await evictOldestIfNeeded();

  const previewId = uuidv4();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-preview-'));
  const pdfPath = path.join(dir, 'main.pdf');
  await fs.writeFile(pdfPath, pdfBuffer);

  const dims = await readPdfDimensions(pdfPath);

  previewCache.set(previewId, {
    id: previewId,
    dir,
    pdfPath,
    pageCount: dims.pageCount,
    widthPt: dims.widthPt,
    heightPt: dims.heightPt,
    inFlightPages: new Map(),
  });

  return {
    previewId,
    pageCount: dims.pageCount,
    widthPt: dims.widthPt,
    heightPt: dims.heightPt,
    compiledAt: new Date().toISOString(),
    scope: params.scope,
    templateMeta: {
      name: detail.name,
      width: detail.page.width,
      height: detail.page.height,
      unit: detail.page.unit,
      bleed: detail.page.bleed,
      twoSided: detail.page.twoSided,
      margins: detail.page.margins,
    },
  };
}

export async function renderPreviewPagePng(
  previewId: string,
  pageNum: number,
  dpi = 144
): Promise<Buffer> {
  if (!/^[a-zA-Z0-9-]+$/.test(previewId)) {
    throw new Error('Invalid previewId');
  }
  const entry = touchEntry(previewId);
  if (!entry) {
    throw new Error(`Preview expired or not found: ${previewId}`);
  }
  if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > entry.pageCount) {
    throw new Error(`Page ${pageNum} out of range (1..${entry.pageCount})`);
  }

  const outPrefix = path.join(entry.dir, `page-${pageNum}`);
  const pngPath = `${outPrefix}.png`;

  try {
    return await fs.readFile(pngPath);
  } catch {
    // not cached yet
  }

  const existingTask = entry.inFlightPages.get(pageNum);
  if (existingTask) return existingTask;

  const task = (async () => {
    const pdftoppm = await resolveBinary('pdftoppm');
    await execFileAsync(
      pdftoppm,
      ['-png', '-r', String(dpi), '-f', String(pageNum), '-l', String(pageNum), '-singlefile', entry.pdfPath, outPrefix],
      { maxBuffer: 15 * 1024 * 1024 }
    );
    return fs.readFile(pngPath);
  })();

  entry.inFlightPages.set(pageNum, task);
  try {
    return await task;
  } finally {
    entry.inFlightPages.delete(pageNum);
  }
}

export async function getPreviewPdfBuffer(previewId: string): Promise<Buffer> {
  if (!/^[a-zA-Z0-9-]+$/.test(previewId)) {
    throw new Error('Invalid previewId');
  }
  const entry = touchEntry(previewId);
  if (!entry) {
    throw new Error(`Preview expired or not found: ${previewId}`);
  }
  return fs.readFile(entry.pdfPath);
}
