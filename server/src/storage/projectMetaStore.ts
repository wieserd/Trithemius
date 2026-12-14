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
  DocumentData,
  ProjectMeta,
  ProjectSummary,
  TipTapNode,
} from '../types.js';
import { countWords, emptyDoc, tipTapToPlainText } from '../convert/tiptapHtml.js';
import {
  ALLOWED_PORTRAIT_EXTS,
  atomicWriteJson,
  getProjectDir,
  getProjectsDir,
  readJsonSafe,
  slugifyTitle,
} from './fsUtils.js';
import { flattenAllZoneDocs } from './binderHelpers.js';
import { loadAllDocs, saveDoc } from './docStore.js';
import { loadEntities } from './entityStore.js';
import { loadBlocks } from './blockStore.js';
import { buildResolveContext } from './usageAndSearch.js';

export async function listProjects(): Promise<ProjectSummary[]> {
  const dir = getProjectsDir();
  await fs.mkdir(dir, { recursive: true });
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const summaries: ProjectSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const project = await readJsonSafe<ProjectMeta>(path.join(dir, entry.name, 'project.json'));
    if (!project) continue;

    const docs = await loadAllDocs(project.id);
    const entities = await loadEntities(project.id);
    const blocks = await loadBlocks(project.id);
    const ctx = buildResolveContext(entities, blocks);

    let wordCount = 0;
    const allDocNodes = flattenAllZoneDocs(project, false);
    for (const dn of allDocNodes) {
      const docData = docs.get(dn.id);
      if (docData) {
        wordCount += countWords(tipTapToPlainText(docData.doc, ctx));
      }
    }

    summaries.push({
      id: project.id,
      title: project.title,
      author: project.author,
      docCount: allDocNodes.length,
      wordCount,
      updatedAt: project.updatedAt,
      createdAt: project.createdAt,
    });
  }

  return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createProject(input: {
  title: string;
  author?: string;
  id?: string;
  withStarterDoc?: boolean;
}): Promise<ProjectMeta> {
  await fs.mkdir(getProjectsDir(), { recursive: true });
  let id = input.id || `${slugifyTitle(input.title)}-${uuidv4().slice(0, 6)}`;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    id = `project-${uuidv4().slice(0, 8)}`;
  }

  const now = new Date().toISOString();
  const binder: BinderNode[] = [];

  const project: ProjectMeta = {
    id,
    title: input.title.trim() || 'Untitled Project',
    author: (input.author ?? '').trim(),
    createdAt: now,
    updatedAt: now,
    binder,
    trash: [],
    settings: {
      defaultTemplateId: 'kdp-paperback-6x9',
      fontFamily: 'serif',
      exportFormat: 'pdf',
      includeToc: true,
      exportDate: '',
    },
  };

  const pDir = getProjectDir(id);
  await fs.mkdir(path.join(pDir, 'docs'), { recursive: true });
  await fs.mkdir(path.join(pDir, 'blocks'), { recursive: true });
  await fs.mkdir(path.join(pDir, 'templates'), { recursive: true });

  if (input.withStarterDoc !== false) {
    const chId = uuidv4();
    const secId = uuidv4();
    binder.push({
      id: chId,
      title: 'Chapter 1',
      type: 'folder',
      includeInCompile: true,
      createdAt: now,
      updatedAt: now,
      children: [
        {
          id: secId,
          title: 'Opening Scene',
          type: 'doc',
          includeInCompile: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });
    await saveDoc(id, {
      id: secId,
      doc: emptyDoc(
        'Begin writing here. Type @ to insert a character or concept, or insert a reusable block from the toolbar.'
      ),
      synopsis: '',
      notes: '',
      updatedAt: now,
    });
  }

  await atomicWriteJson(path.join(pDir, 'project.json'), project);
  await atomicWriteJson(path.join(pDir, 'entities.json'), []);
  return project;
}

export async function loadProject(projectId: string): Promise<ProjectMeta> {
  const project = await readJsonSafe<ProjectMeta>(path.join(getProjectDir(projectId), 'project.json'));
  if (!project) {
    throw new Error(`Project not found: ${projectId}`);
  }
  return project;
}

export async function saveProject(project: ProjectMeta): Promise<ProjectMeta> {
  project.updatedAt = new Date().toISOString();
  await atomicWriteJson(path.join(getProjectDir(project.id), 'project.json'), project);
  return project;
}

export async function deleteProject(projectId: string): Promise<void> {
  const dir = getProjectDir(projectId);
  await fs.rm(dir, { recursive: true, force: true });
}

export function getBookAssetsDir(projectId: string): string {
  return path.join(getProjectDir(projectId), 'assets', 'book');
}

export async function saveProjectTitleImage(
  projectId: string,
  originalName: string,
  buffer: Buffer
): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  const ext = path.extname(originalName).toLowerCase() || '.png';
  if (!ALLOWED_PORTRAIT_EXTS.has(ext)) {
    throw new Error(`Unsupported title image format: ${ext}`);
  }
  const dir = getBookAssetsDir(projectId);
  await fs.mkdir(dir, { recursive: true });

  const prevFile = project.settings.bookMeta?.titleImageFile;
  if (prevFile && /^[a-zA-Z0-9._-]+$/.test(prevFile)) {
    await fs.rm(path.join(dir, prevFile), { force: true });
  }

  const filename = `title-${uuidv4()}${ext}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  project.settings.bookMeta = {
    ...(project.settings.bookMeta ?? {}),
    titleImageFile: filename,
  };
  return saveProject(project);
}

export async function clearProjectTitleImage(projectId: string): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  const prevFile = project.settings.bookMeta?.titleImageFile;
  if (prevFile && /^[a-zA-Z0-9._-]+$/.test(prevFile)) {
    await fs.rm(path.join(getBookAssetsDir(projectId), prevFile), { force: true });
  }
  if (project.settings.bookMeta) {
    delete project.settings.bookMeta.titleImageFile;
  }
  return saveProject(project);
}

export function getBookAssetPath(projectId: string, filename: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    throw new Error('Invalid asset filename');
  }
  return path.join(getBookAssetsDir(projectId), filename);
}

export async function saveProjectInlineImage(
  projectId: string,
  originalName: string,
  buffer: Buffer
): Promise<{ filename: string; url: string }> {
  await loadProject(projectId);
  const ext = path.extname(originalName).toLowerCase() || '.png';
  if (!ALLOWED_PORTRAIT_EXTS.has(ext)) {
    throw new Error(`Unsupported image format: ${ext}`);
  }
  const dir = getBookAssetsDir(projectId);
  await fs.mkdir(dir, { recursive: true });
  const filename = `img-${uuidv4()}${ext}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  return {
    filename,
    url: `/api/projects/${encodeURIComponent(projectId)}/assets/book/${encodeURIComponent(filename)}`,
  };
}

export function collectDocImageAssets(
  projectId: string,
  docs: Map<string, DocumentData>,
  blocks: ContentBlock[]
): Array<{ fileName: string; sourcePath: string }> {
  const seen = new Set<string>();
  const assets: Array<{ fileName: string; sourcePath: string }> = [];

  const visit = (node: TipTapNode | undefined) => {
    if (!node) return;
    if (node.type === 'docImage') {
      const filename = typeof node.attrs?.filename === 'string' ? node.attrs.filename.trim() : '';
      if (filename && /^[a-zA-Z0-9._-]+$/.test(filename) && !seen.has(filename)) {
        seen.add(filename);
        assets.push({ fileName: filename, sourcePath: getBookAssetPath(projectId, filename) });
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        visit(child);
      }
    }
  };

  for (const doc of docs.values()) {
    visit(doc.doc);
  }
  for (const block of blocks) {
    visit(block.doc);
  }
  return assets;
}
