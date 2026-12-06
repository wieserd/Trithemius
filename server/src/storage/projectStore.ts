import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  BinderNode,
  ContentBlock,
  ContinuationSeparator,
  DocumentData,
  Entity,
  EntityKind,
  NodeType,
  ProjectMeta,
  ProjectSummary,
  SectionRole,
  TipTapNode,
  UsageStat,
} from '../types.js';
import { VALID_SECTION_ROLES, VALID_SEPARATORS } from '../latex/sectionRoles.js';
import {
  collectRefsInDoc,
  countWords,
  emptyDoc,
  ResolveContext,
  tipTapToPlainText,
} from '../convert/tiptapHtml.js';

export function getAppRoot(): string {
  return process.env.TRITHEMIUS_ROOT || path.resolve(process.cwd());
}

export function getProjectsDir(): string {
  return process.env.TRITHEMIUS_PROJECTS_DIR || path.join(getAppRoot(), 'projects');
}

export function getGlobalTemplatesDir(): string {
  return process.env.TRITHEMIUS_TEMPLATES_DIR || path.join(getAppRoot(), 'templates');
}

export function getAddonsDir(): string {
  return process.env.TRITHEMIUS_ADDONS_DIR || path.join(getAppRoot(), 'addons');
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'project';
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, filePath);
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getProjectDir(projectId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(projectId)) {
    throw new Error(`Invalid project ID: ${projectId}`);
  }
  return path.join(getProjectsDir(), projectId);
}

function walkBinder(
  nodes: BinderNode[],
  fn: (node: BinderNode, parentList: BinderNode[], index: number, depth: number) => boolean | void,
  depth = 0
): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (fn(node, nodes, i, depth) === true) return true;
    if (node.children && node.children.length > 0) {
      if (walkBinder(node.children, fn, depth + 1)) return true;
    }
  }
  return false;
}

export function findNode(nodes: BinderNode[], nodeId: string): BinderNode | null {
  let found: BinderNode | null = null;
  walkBinder(nodes, (node) => {
    if (node.id === nodeId) {
      found = node;
      return true;
    }
  });
  return found;
}

export function flattenBinderDocs(nodes: BinderNode[], onlyIncluded = false): BinderNode[] {
  const out: BinderNode[] = [];
  for (const node of nodes) {
    if (onlyIncluded && !node.includeInCompile) continue;
    if (node.type === 'doc') out.push(node);
    if (node.children) out.push(...flattenBinderDocs(node.children, onlyIncluded));
  }
  return out;
}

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
    const allDocNodes = flattenBinderDocs(project.binder, false);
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
  let id = input.id || `${slugify(input.title)}-${uuidv4().slice(0, 6)}`;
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
      doc: emptyDoc('Begin writing here. Type @ to insert a character or concept, or insert a reusable block from the toolbar.'),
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

export async function loadDoc(projectId: string, docId: string): Promise<DocumentData> {
  if (!/^[a-zA-Z0-9_-]+$/.test(docId)) {
    throw new Error(`Invalid docId: ${docId}`);
  }
  const filePath = path.join(getProjectDir(projectId), 'docs', `${docId}.json`);
  const existing = await readJsonSafe<DocumentData>(filePath);
  if (existing) return existing;
  return {
    id: docId,
    doc: emptyDoc(),
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

export async function saveDoc(projectId: string, data: DocumentData): Promise<DocumentData> {
  if (!/^[a-zA-Z0-9_-]+$/.test(data.id)) {
    throw new Error(`Invalid docId: ${data.id}`);
  }
  data.updatedAt = new Date().toISOString();
  const filePath = path.join(getProjectDir(projectId), 'docs', `${data.id}.json`);
  await atomicWriteJson(filePath, data);
  return data;
}

export async function loadAllDocs(projectId: string): Promise<Map<string, DocumentData>> {
  const docsDir = path.join(getProjectDir(projectId), 'docs');
  const map = new Map<string, DocumentData>();
  try {
    const entries = await fs.readdir(docsDir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const doc = await readJsonSafe<DocumentData>(path.join(docsDir, f));
      if (doc) map.set(doc.id, doc);
    }
  } catch {
    // empty
  }
  return map;
}

export async function createBinderNode(
  projectId: string,
  input: {
    title: string;
    type: NodeType;
    parentId?: string | null;
    afterNodeId?: string | null;
    beforeNodeId?: string | null;
    doc?: TipTapNode;
    synopsis?: string;
    notes?: string;
    includeInCompile?: boolean;
    compileRole?: SectionRole;
    pageBreakBefore?: boolean;
    separatorBefore?: 'auto' | ContinuationSeparator;
    scrivenerUuid?: string;
  }
): Promise<{ project: ProjectMeta; node: BinderNode }> {
  const project = await loadProject(projectId);
  const now = new Date().toISOString();
  const validRole =
    input.compileRole && input.compileRole !== 'auto' && VALID_SECTION_ROLES.has(input.compileRole)
      ? input.compileRole
      : undefined;
  const validSep =
    input.separatorBefore &&
    input.separatorBefore !== 'auto' &&
    VALID_SEPARATORS.has(input.separatorBefore as ContinuationSeparator)
      ? input.separatorBefore
      : undefined;

  const node: BinderNode = {
    id: uuidv4(),
    title: input.title.trim() || (input.type === 'folder' ? 'New Folder' : 'Untitled Section'),
    type: input.type,
    includeInCompile: input.includeInCompile ?? true,
    ...(validRole ? { compileRole: validRole } : {}),
    ...(input.pageBreakBefore ? { pageBreakBefore: true } : {}),
    ...(validSep ? { separatorBefore: validSep } : {}),
    createdAt: now,
    updatedAt: now,
    ...(input.scrivenerUuid ? { scrivenerUuid: input.scrivenerUuid } : {}),
    ...(input.type === 'folder' ? { children: [] } : {}),
  };

  if (input.afterNodeId) {
    let inserted = false;
    walkBinder(project.binder, (target, parentList, index) => {
      if (target.id === input.afterNodeId) {
        parentList.splice(index + 1, 0, node);
        inserted = true;
        return true;
      }
    });
    if (!inserted) throw new Error(`Reference node not found: ${input.afterNodeId}`);
  } else if (input.beforeNodeId) {
    let inserted = false;
    walkBinder(project.binder, (target, parentList, index) => {
      if (target.id === input.beforeNodeId) {
        parentList.splice(index, 0, node);
        inserted = true;
        return true;
      }
    });
    if (!inserted) throw new Error(`Reference node not found: ${input.beforeNodeId}`);
  } else if (input.parentId) {
    const parent = findNode(project.binder, input.parentId);
    if (!parent) throw new Error(`Parent node not found: ${input.parentId}`);
    parent.children = parent.children ?? [];
    parent.children.push(node);
  } else {
    project.binder.push(node);
  }

  await saveDoc(projectId, {
    id: node.id,
    doc: input.doc ?? emptyDoc(),
    synopsis: input.synopsis ?? '',
    notes: input.notes ?? '',
    updatedAt: now,
  });

  await saveProject(project);
  return { project, node };
}

export async function updateBinderNode(
  projectId: string,
  nodeId: string,
  patch: {
    title?: string;
    includeInCompile?: boolean;
    compileRole?: SectionRole;
    pageBreakBefore?: boolean;
    separatorBefore?: 'auto' | ContinuationSeparator;
  }
): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  const node = findNode(project.binder, nodeId) ?? findNode(project.trash, nodeId);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if (patch.title !== undefined) node.title = patch.title.trim() || node.title;
  if (patch.includeInCompile !== undefined) node.includeInCompile = patch.includeInCompile;
  if (patch.compileRole !== undefined) {
    if (patch.compileRole === 'auto') {
      delete node.compileRole;
    } else if (VALID_SECTION_ROLES.has(patch.compileRole)) {
      node.compileRole = patch.compileRole;
    }
  }
  if (patch.pageBreakBefore !== undefined) {
    if (patch.pageBreakBefore) {
      node.pageBreakBefore = true;
    } else {
      delete node.pageBreakBefore;
    }
  }
  if (patch.separatorBefore !== undefined) {
    if (patch.separatorBefore === 'auto') {
      delete node.separatorBefore;
    } else if (VALID_SEPARATORS.has(patch.separatorBefore as ContinuationSeparator)) {
      node.separatorBefore = patch.separatorBefore;
    }
  }
  node.updatedAt = new Date().toISOString();
  return saveProject(project);
}

export async function moveNodeToTrash(projectId: string, nodeId: string): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  let removed: BinderNode | null = null;
  walkBinder(project.binder, (node, parentList, index) => {
    if (node.id === nodeId) {
      removed = parentList.splice(index, 1)[0];
      return true;
    }
  });
  if (!removed) throw new Error(`Node not found in binder: ${nodeId}`);
  project.trash.push(removed);
  return saveProject(project);
}

export async function restoreNodeFromTrash(projectId: string, nodeId: string): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  let restored: BinderNode | null = null;
  walkBinder(project.trash, (node, parentList, index) => {
    if (node.id === nodeId) {
      restored = parentList.splice(index, 1)[0];
      return true;
    }
  });
  if (!restored) throw new Error(`Node not found in trash: ${nodeId}`);
  project.binder.push(restored);
  return saveProject(project);
}

export async function replaceBinder(projectId: string, binder: BinderNode[]): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  project.binder = binder;
  return saveProject(project);
}

export async function batchUpdateBinderRole(
  projectId: string,
  nodeIds: string[],
  compileRole: SectionRole
): Promise<ProjectMeta> {
  if (!VALID_SECTION_ROLES.has(compileRole)) {
    throw new Error(`Invalid section role: ${compileRole}`);
  }
  const project = await loadProject(projectId);
  const targets = new Set(nodeIds);
  const now = new Date().toISOString();
  walkBinder(project.binder, (node) => {
    if (!targets.has(node.id)) return;
    if (compileRole === 'auto') {
      delete node.compileRole;
    } else {
      node.compileRole = compileRole;
    }
    node.updatedAt = now;
  });
  return saveProject(project);
}

export async function loadEntities(projectId: string): Promise<Entity[]> {
  return (await readJsonSafe<Entity[]>(path.join(getProjectDir(projectId), 'entities.json'))) ?? [];
}

export async function saveEntities(projectId: string, entities: Entity[]): Promise<Entity[]> {
  await atomicWriteJson(path.join(getProjectDir(projectId), 'entities.json'), entities);
  return entities;
}

export async function upsertEntity(
  projectId: string,
  input: {
    id?: string;
    name: string;
    kind: EntityKind;
    aliases?: string[];
    notes?: string;
    color?: string;
  }
): Promise<Entity> {
  const list = await loadEntities(projectId);
  if (input.id) {
    const existing = list.find((e) => e.id === input.id);
    if (existing) {
      existing.name = input.name.trim() || existing.name;
      existing.kind = input.kind;
      if (input.aliases !== undefined) existing.aliases = input.aliases;
      if (input.notes !== undefined) existing.notes = input.notes;
      if (input.color !== undefined) existing.color = input.color;
      await saveEntities(projectId, list);
      return existing;
    }
  }
  const created: Entity = {
    id: input.id || uuidv4(),
    name: input.name.trim() || 'Unnamed Entity',
    kind: input.kind || 'character',
    aliases: input.aliases ?? [],
    notes: input.notes ?? '',
    color: input.color ?? '#2F5D8A',
  };
  list.push(created);
  await saveEntities(projectId, list);
  return created;
}

export async function deleteEntity(projectId: string, entityId: string): Promise<void> {
  const list = await loadEntities(projectId);
  const filtered = list.filter((e) => e.id !== entityId);
  await saveEntities(projectId, filtered);
}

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

export async function deleteBlock(projectId: string, blockId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(blockId)) return;
  await fs.rm(path.join(getProjectDir(projectId), 'blocks', `${blockId}.json`), { force: true });
}

export async function convertBinderNodeToBlock(
  projectId: string,
  nodeId: string,
  options?: { folder?: string; replaceInPreviousDoc?: boolean }
): Promise<{ project: ProjectMeta; block: ContentBlock; insertedIntoDocId: string | null }> {
  const project = await loadProject(projectId);
  const flatDocs: BinderNode[] = [];
  walkBinder(project.binder, (node) => {
    if (node.type === 'doc' || node.id === nodeId) {
      flatDocs.push(node);
    }
  });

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

  walkBinder(project.binder, (node, parentList, index) => {
    if (node.id === nodeId) {
      parentList.splice(index, 1);
      return true;
    }
  });
  const savedProject = await saveProject(project);
  return { project: savedProject, block, insertedIntoDocId };
}

export function buildResolveContext(entities: Entity[], blocks: ContentBlock[]): ResolveContext {
  return {
    entities: new Map(entities.map((e) => [e.id, e])),
    blocks: new Map(blocks.map((b) => [b.id, b])),
  };
}

export async function computeUsageStats(projectId: string): Promise<{
  entityUsage: Record<string, UsageStat>;
  blockUsage: Record<string, UsageStat>;
}> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const blocks = await loadBlocks(projectId);

  const entityUsage: Record<string, UsageStat> = {};
  const blockUsage: Record<string, UsageStat> = {};

  const ensureStat = (map: Record<string, UsageStat>, id: string): UsageStat => {
    if (!map[id]) map[id] = { count: 0, docIds: [], locations: [] };
    return map[id];
  };

  const recordRef = (
    map: Record<string, UsageStat>,
    refId: string,
    owner: { docId: string; title: string; path: string; isDoc: boolean }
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
          const owner = {
            docId: node.id,
            title: node.title,
            path: nextTrail.join(' > '),
            isDoc: true,
          };
          for (const eid of entityIds) recordRef(entityUsage, eid, owner);
          for (const bid of blockIds) recordRef(blockUsage, bid, owner);
        }
      }
      if (node.children && node.children.length > 0) {
        walkWithTrail(node.children, nextTrail);
      }
    }
  };

  walkWithTrail(project.binder, []);

  for (const blk of blocks) {
    const { entityIds, blockIds } = collectRefsInDoc(blk.doc);
    const owner = { docId: blk.id, title: blk.title, path: blk.title, isDoc: false };
    for (const eid of entityIds) recordRef(entityUsage, eid, owner);
    for (const bid of blockIds) recordRef(blockUsage, bid, owner);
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

  for (const node of flattenBinderDocs(project.binder, false)) {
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
    if (!q || ent.name.toLowerCase().includes(q) || ent.notes.toLowerCase().includes(q)) {
      results.push({ id: ent.id, kind: 'entity', title: ent.name, snippet: `${ent.kind} — ${ent.notes.slice(0, 80)}` });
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
