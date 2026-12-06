import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  AppSettings,
  BinderNode,
  BookZone,
  ContentBlock,
  ContinuationSeparator,
  DocumentData,
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityRelationship,
  EntityVariant,
  NodeType,
  PageStartRule,
  ProjectMeta,
  ProjectSummary,
  SectionRole,
  SpecialPageKind,
  TipTapNode,
  UiLanguage,
  UsageStat,
} from '../types.js';
import {
  VALID_PAGE_STARTS,
  VALID_SECTION_ROLES,
  VALID_SEPARATORS,
  VALID_SPECIAL_KINDS,
} from '../latex/sectionRoles.js';
import {
  collectRefsInDoc,
  countWords,
  emptyDoc,
  extractEntitySnippets,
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

const VALID_UI_LANGUAGES = new Set<UiLanguage>(['en', 'de', 'es', 'it', 'ru']);

export function getDefaultAppSettings(): AppSettings {
  return {
    language: 'en',
    uiDensity: 'comfortable',
    editorFontSize: 'normal',
    defaultEditorFont: 'serif',
    defaultWriteView: 'continuous',
  };
}

export function normalizeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const def = getDefaultAppSettings();
  return {
    language: raw?.language && VALID_UI_LANGUAGES.has(raw.language) ? raw.language : def.language,
    uiDensity: raw?.uiDensity === 'compact' ? 'compact' : def.uiDensity,
    editorFontSize:
      raw?.editorFontSize === 'small' || raw?.editorFontSize === 'large'
        ? raw.editorFontSize
        : def.editorFontSize,
    defaultEditorFont:
      raw?.defaultEditorFont === 'sans' || raw?.defaultEditorFont === 'mono'
        ? raw.defaultEditorFont
        : def.defaultEditorFont,
    defaultWriteView:
      raw?.defaultWriteView === 'single' || raw?.defaultWriteView === 'print'
        ? raw.defaultWriteView
        : def.defaultWriteView,
  };
}

export async function loadAppSettings(): Promise<AppSettings> {
  const saved = await readJsonSafe<Partial<AppSettings>>(path.join(getAppRoot(), 'app-settings.json'));
  return normalizeAppSettings(saved);
}

export async function saveAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadAppSettings();
  const next = normalizeAppSettings({ ...current, ...patch });
  await atomicWriteJson(path.join(getAppRoot(), 'app-settings.json'), next);
  return next;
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

export function getZoneList(project: ProjectMeta, zone: BookZone): BinderNode[] {
  if (zone === 'front') {
    if (!project.frontMatter) project.frontMatter = [];
    return project.frontMatter;
  }
  if (zone === 'back') {
    if (!project.backMatter) project.backMatter = [];
    return project.backMatter;
  }
  return project.binder;
}

export function allZoneTrees(project: ProjectMeta): Array<{ zone: BookZone; nodes: BinderNode[] }> {
  return [
    { zone: 'front', nodes: project.frontMatter ?? [] },
    { zone: 'body', nodes: project.binder },
    { zone: 'back', nodes: project.backMatter ?? [] },
  ];
}

export function findNodeAcrossZones(
  project: ProjectMeta,
  nodeId: string
): { node: BinderNode; zone: BookZone } | null {
  for (const { zone, nodes } of allZoneTrees(project)) {
    const found = findNode(nodes, nodeId);
    if (found) return { node: found, zone };
  }
  return null;
}

export function flattenAllZoneDocs(project: ProjectMeta, onlyIncluded = false): BinderNode[] {
  return [
    ...flattenBinderDocs(project.frontMatter ?? [], onlyIncluded),
    ...flattenBinderDocs(project.binder, onlyIncluded),
    ...flattenBinderDocs(project.backMatter ?? [], onlyIncluded),
  ];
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
    zone?: BookZone;
    parentId?: string | null;
    afterNodeId?: string | null;
    beforeNodeId?: string | null;
    doc?: TipTapNode;
    synopsis?: string;
    notes?: string;
    includeInCompile?: boolean;
    compileRole?: SectionRole;
    specialKind?: SpecialPageKind;
    pageStart?: PageStartRule;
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
  const validKind =
    input.specialKind && VALID_SPECIAL_KINDS.has(input.specialKind) ? input.specialKind : undefined;
  const validPageStart =
    input.pageStart && input.pageStart !== 'auto' && VALID_PAGE_STARTS.has(input.pageStart)
      ? input.pageStart
      : undefined;

  const node: BinderNode = {
    id: uuidv4(),
    title: input.title.trim() || (input.type === 'folder' ? 'New Folder' : 'Untitled Section'),
    type: input.type,
    includeInCompile: input.includeInCompile ?? true,
    ...(validRole ? { compileRole: validRole } : {}),
    ...(validKind ? { specialKind: validKind } : {}),
    ...(validPageStart ? { pageStart: validPageStart } : {}),
    ...(input.pageBreakBefore ? { pageBreakBefore: true } : {}),
    ...(validSep ? { separatorBefore: validSep } : {}),
    createdAt: now,
    updatedAt: now,
    ...(input.scrivenerUuid ? { scrivenerUuid: input.scrivenerUuid } : {}),
    ...(input.type === 'folder' ? { children: [] } : {}),
  };

  if (input.afterNodeId) {
    let inserted = false;
    for (const { nodes } of allZoneTrees(project)) {
      walkBinder(nodes, (target, parentList, index) => {
        if (target.id === input.afterNodeId) {
          parentList.splice(index + 1, 0, node);
          inserted = true;
          return true;
        }
      });
      if (inserted) break;
    }
    if (!inserted) throw new Error(`Reference node not found: ${input.afterNodeId}`);
  } else if (input.beforeNodeId) {
    let inserted = false;
    for (const { nodes } of allZoneTrees(project)) {
      walkBinder(nodes, (target, parentList, index) => {
        if (target.id === input.beforeNodeId) {
          parentList.splice(index, 0, node);
          inserted = true;
          return true;
        }
      });
      if (inserted) break;
    }
    if (!inserted) throw new Error(`Reference node not found: ${input.beforeNodeId}`);
  } else if (input.parentId) {
    const found = findNodeAcrossZones(project, input.parentId);
    if (!found) throw new Error(`Parent node not found: ${input.parentId}`);
    found.node.children = found.node.children ?? [];
    found.node.children.push(node);
  } else {
    const targetZone: BookZone = input.zone === 'front' || input.zone === 'back' ? input.zone : 'body';
    getZoneList(project, targetZone).push(node);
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
    specialKind?: SpecialPageKind | null;
    pageStart?: PageStartRule;
    pageBreakBefore?: boolean;
    separatorBefore?: 'auto' | ContinuationSeparator;
  }
): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  const found = findNodeAcrossZones(project, nodeId);
  const node = found?.node ?? findNode(project.trash, nodeId);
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
  if (patch.specialKind !== undefined) {
    if (patch.specialKind === null) {
      delete node.specialKind;
    } else if (VALID_SPECIAL_KINDS.has(patch.specialKind)) {
      node.specialKind = patch.specialKind;
    }
  }
  if (patch.pageStart !== undefined) {
    if (patch.pageStart === 'auto') {
      delete node.pageStart;
    } else if (VALID_PAGE_STARTS.has(patch.pageStart)) {
      node.pageStart = patch.pageStart;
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
  for (const { nodes } of allZoneTrees(project)) {
    walkBinder(nodes, (node, parentList, index) => {
      if (node.id === nodeId) {
        removed = parentList.splice(index, 1)[0];
        return true;
      }
    });
    if (removed) break;
  }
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

export async function replaceBookZones(
  projectId: string,
  zones: {
    frontMatter?: BinderNode[];
    binder?: BinderNode[];
    backMatter?: BinderNode[];
  }
): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  if (Array.isArray(zones.frontMatter)) project.frontMatter = zones.frontMatter;
  if (Array.isArray(zones.binder)) project.binder = zones.binder;
  if (Array.isArray(zones.backMatter)) project.backMatter = zones.backMatter;
  return saveProject(project);
}

export type FrontMatterPresetId = 'classic-literary' | 'compact-novel' | 'nonfiction';

export async function applyFrontMatterPreset(
  projectId: string,
  presetId: FrontMatterPresetId,
  options?: { replace?: boolean }
): Promise<ProjectMeta> {
  const project = await loadProject(projectId);
  const now = new Date().toISOString();

  type SpecItem = {
    title: string;
    specialKind: SpecialPageKind;
    pageStart: PageStartRule;
    starterText?: string;
    italic?: boolean;
  };

  const specs: Record<FrontMatterPresetId, SpecItem[]> = {
    'classic-literary': [
      { title: 'Half-Title', specialKind: 'half-title', pageStart: 'odd' },
      {
        title: 'Synopsis',
        specialKind: 'synopsis',
        pageStart: 'next',
        starterText: 'Brief introduction or series blurb printed on the verso of the half-title.',
      },
      { title: 'Title Page', specialKind: 'title-page', pageStart: 'odd' },
      { title: 'Copyright', specialKind: 'copyright', pageStart: 'next' },
      { title: 'Minor Title', specialKind: 'minor-title', pageStart: 'odd' },
      { title: 'Dedication', specialKind: 'dedication', pageStart: 'next', starterText: 'For …', italic: true },
      { title: 'Table of Contents', specialKind: 'toc', pageStart: 'odd' },
      {
        title: 'Epigraph',
        specialKind: 'epigraph',
        pageStart: 'next',
        starterText: 'Every true order begins by giving each part its rightful place.',
        italic: true,
      },
      { title: 'Blank Page', specialKind: 'blank-page', pageStart: 'next' },
    ],
    'compact-novel': [
      { title: 'Half-Title', specialKind: 'half-title', pageStart: 'odd' },
      { title: 'Title Page', specialKind: 'title-page', pageStart: 'odd' },
      { title: 'Copyright', specialKind: 'copyright', pageStart: 'next' },
      { title: 'Dedication', specialKind: 'dedication', pageStart: 'odd', starterText: 'For …', italic: true },
    ],
    nonfiction: [
      { title: 'Title Page', specialKind: 'title-page', pageStart: 'odd' },
      { title: 'Copyright', specialKind: 'copyright', pageStart: 'next' },
      {
        title: 'Foreword',
        specialKind: 'foreword',
        pageStart: 'odd',
        starterText: 'Author foreword …',
      },
      { title: 'Table of Contents', specialKind: 'toc', pageStart: 'odd' },
    ],
  };

  const chosen = specs[presetId] ?? specs['classic-literary'];
  const createdNodes: BinderNode[] = [];
  for (const spec of chosen) {
    const id = uuidv4();
    createdNodes.push({
      id,
      title: spec.title,
      type: 'doc',
      includeInCompile: true,
      compileRole: 'frontmatter',
      specialKind: spec.specialKind,
      pageStart: spec.pageStart,
      createdAt: now,
      updatedAt: now,
    });
    const docNode: TipTapNode = spec.starterText
      ? {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: spec.starterText,
                  ...(spec.italic ? { marks: [{ type: 'italic' }] } : {}),
                },
              ],
            },
          ],
        }
      : emptyDoc();
    await saveDoc(projectId, {
      id,
      doc: docNode,
      synopsis: '',
      notes: '',
      updatedAt: now,
    });
  }

  project.frontMatter = options?.replace === false ? [...(project.frontMatter ?? []), ...createdNodes] : createdNodes;

  if (!project.settings.pagination) {
    project.settings.pagination = {
      numberingMode: 'continuous-hidden',
      bodyStartOn: 'odd',
      chapterStartOn: 'odd',
      partStartOn: 'odd',
    };
  }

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
  for (const { nodes } of allZoneTrees(project)) {
    walkBinder(nodes, (node) => {
      if (!targets.has(node.id)) return;
      if (compileRole === 'auto') {
        delete node.compileRole;
      } else {
        node.compileRole = compileRole;
      }
      node.updatedAt = now;
    });
  }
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
    folder?: string;
    shortDescription?: string;
    aliases?: string[];
    variants?: EntityVariant[];
    attributes?: EntityAttribute[];
    relationships?: EntityRelationship[];
    milestones?: EntityMilestone[];
    portraitFile?: string;
    includeInCastList?: boolean;
    includeInIndex?: boolean;
    notes?: string;
    color?: string;
  }
): Promise<Entity> {
  const list = await loadEntities(projectId);
  const sanitizeVariants = (items?: EntityVariant[]) =>
    (items ?? [])
      .map((v) => ({
        id: String(v.id || uuidv4()),
        label: String(v.label ?? '').trim(),
        value: String(v.value ?? '').trim(),
      }))
      .filter((v) => v.label || v.value);
  const sanitizeAttributes = (items?: EntityAttribute[]) =>
    (items ?? [])
      .map((a) => ({ key: String(a.key ?? '').trim(), value: String(a.value ?? '').trim() }))
      .filter((a) => a.key || a.value);
  const sanitizeRelationships = (items?: EntityRelationship[]) =>
    (items ?? [])
      .map((r) => ({
        id: String(r.id || uuidv4()),
        targetEntityId: String(r.targetEntityId ?? '').trim(),
        label: String(r.label ?? '').trim(),
        ...(r.notes && r.notes.trim() ? { notes: r.notes.trim() } : {}),
      }))
      .filter((r) => r.targetEntityId && r.label);
  const sanitizeMilestones = (items?: EntityMilestone[]) =>
    (items ?? [])
      .map((m) => ({
        id: String(m.id || uuidv4()),
        docId: String(m.docId ?? '').trim(),
        summary: String(m.summary ?? '').trim(),
      }))
      .filter((m) => m.docId && m.summary);

  if (input.id) {
    const existing = list.find((e) => e.id === input.id);
    if (existing) {
      if (input.name !== undefined) existing.name = input.name.trim() || existing.name;
      if (input.kind !== undefined) existing.kind = input.kind;
      if (input.folder !== undefined) {
        const cleanFolder = input.folder.trim();
        if (cleanFolder) existing.folder = cleanFolder;
        else delete existing.folder;
      }
      if (input.shortDescription !== undefined) {
        const cleanDesc = input.shortDescription.trim();
        if (cleanDesc) existing.shortDescription = cleanDesc;
        else delete existing.shortDescription;
      }
      if (input.aliases !== undefined) {
        existing.aliases = input.aliases.map((a) => String(a).trim()).filter(Boolean);
      }
      if (input.variants !== undefined) existing.variants = sanitizeVariants(input.variants);
      if (input.attributes !== undefined) existing.attributes = sanitizeAttributes(input.attributes);
      if (input.relationships !== undefined) existing.relationships = sanitizeRelationships(input.relationships);
      if (input.milestones !== undefined) existing.milestones = sanitizeMilestones(input.milestones);
      if (input.portraitFile !== undefined) {
        const cleanPortrait = input.portraitFile.trim();
        if (cleanPortrait) existing.portraitFile = cleanPortrait;
        else delete existing.portraitFile;
      }
      if (input.includeInCastList !== undefined) existing.includeInCastList = Boolean(input.includeInCastList);
      if (input.includeInIndex !== undefined) existing.includeInIndex = Boolean(input.includeInIndex);
      if (input.notes !== undefined) existing.notes = input.notes;
      if (input.color !== undefined) existing.color = input.color;
      await saveEntities(projectId, list);
      return existing;
    }
  }

  const cleanFolder = input.folder?.trim() ?? '';
  const cleanDesc = input.shortDescription?.trim() ?? '';
  const cleanPortrait = input.portraitFile?.trim() ?? '';
  const created: Entity = {
    id: input.id || uuidv4(),
    name: input.name.trim() || 'Unnamed Entity',
    kind: input.kind || 'character',
    ...(cleanFolder ? { folder: cleanFolder } : {}),
    ...(cleanDesc ? { shortDescription: cleanDesc } : {}),
    aliases: (input.aliases ?? []).map((a) => String(a).trim()).filter(Boolean),
    ...(input.variants ? { variants: sanitizeVariants(input.variants) } : {}),
    ...(input.attributes ? { attributes: sanitizeAttributes(input.attributes) } : {}),
    ...(input.relationships ? { relationships: sanitizeRelationships(input.relationships) } : {}),
    ...(input.milestones ? { milestones: sanitizeMilestones(input.milestones) } : {}),
    ...(cleanPortrait ? { portraitFile: cleanPortrait } : {}),
    ...(input.includeInCastList !== undefined ? { includeInCastList: Boolean(input.includeInCastList) } : {}),
    ...(input.includeInIndex !== undefined ? { includeInIndex: Boolean(input.includeInIndex) } : {}),
    notes: input.notes ?? '',
    color: input.color ?? '#2F5D8A',
  };
  list.push(created);
  await saveEntities(projectId, list);
  return created;
}

export function getEntityAssetsDir(projectId: string): string {
  return path.join(getProjectDir(projectId), 'assets', 'entities');
}

const ALLOWED_PORTRAIT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export async function saveEntityPortrait(
  projectId: string,
  entityId: string,
  originalName: string,
  buffer: Buffer
): Promise<Entity> {
  const list = await loadEntities(projectId);
  const existing = list.find((e) => e.id === entityId);
  if (!existing) {
    throw new Error(`Entity not found: ${entityId}`);
  }
  const ext = path.extname(originalName).toLowerCase() || '.png';
  if (!ALLOWED_PORTRAIT_EXTS.has(ext)) {
    throw new Error(`Unsupported portrait image format: ${ext}`);
  }

  const dir = getEntityAssetsDir(projectId);
  await fs.mkdir(dir, { recursive: true });

  if (existing.portraitFile && /^[a-zA-Z0-9._-]+$/.test(existing.portraitFile)) {
    await fs.rm(path.join(dir, existing.portraitFile), { force: true });
  }

  const filename = `${uuidv4()}${ext}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  existing.portraitFile = filename;
  await saveEntities(projectId, list);
  return existing;
}

export async function clearEntityPortrait(projectId: string, entityId: string): Promise<Entity> {
  const list = await loadEntities(projectId);
  const existing = list.find((e) => e.id === entityId);
  if (!existing) {
    throw new Error(`Entity not found: ${entityId}`);
  }
  if (existing.portraitFile && /^[a-zA-Z0-9._-]+$/.test(existing.portraitFile)) {
    await fs.rm(path.join(getEntityAssetsDir(projectId), existing.portraitFile), { force: true });
  }
  delete existing.portraitFile;
  await saveEntities(projectId, list);
  return existing;
}

export function getEntityPortraitPath(projectId: string, filename: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    throw new Error('Invalid asset filename');
  }
  return path.join(getEntityAssetsDir(projectId), filename);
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

export async function deleteEntity(projectId: string, entityId: string): Promise<void> {
  const list = await loadEntities(projectId);
  const target = list.find((e) => e.id === entityId);
  if (target?.portraitFile && /^[a-zA-Z0-9._-]+$/.test(target.portraitFile)) {
    await fs.rm(path.join(getEntityAssetsDir(projectId), target.portraitFile), { force: true });
  }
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
  const entities = await loadEntities(projectId);
  const blocks = await loadBlocks(projectId);
  const resolveCtx = buildResolveContext(entities, blocks);

  const entityUsage: Record<string, UsageStat> = {};
  const blockUsage: Record<string, UsageStat> = {};

  const ensureStat = (map: Record<string, UsageStat>, id: string): UsageStat => {
    if (!map[id]) map[id] = { count: 0, docIds: [], locations: [] };
    return map[id];
  };

  const recordRef = (
    map: Record<string, UsageStat>,
    refId: string,
    owner: { docId: string; title: string; path: string; isDoc: boolean },
    snippets?: string[]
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
          ...(snippets && snippets.length > 0 ? { snippets } : {}),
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
          const snippetMap = entityIds.length > 0 ? extractEntitySnippets(doc.doc, resolveCtx) : null;
          const owner = {
            docId: node.id,
            title: node.title,
            path: nextTrail.join(' > '),
            isDoc: true,
          };
          for (const eid of entityIds) {
            recordRef(entityUsage, eid, owner, snippetMap?.get(eid));
          }
          for (const bid of blockIds) recordRef(blockUsage, bid, owner);
        }
      }
      if (node.children && node.children.length > 0) {
        walkWithTrail(node.children, nextTrail);
      }
    }
  };

  walkWithTrail(project.frontMatter ?? [], ['Front Matter']);
  walkWithTrail(project.binder, []);
  walkWithTrail(project.backMatter ?? [], ['Back Matter']);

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

  for (const node of flattenAllZoneDocs(project, false)) {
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
    const haystack = [
      ent.name,
      ent.shortDescription ?? '',
      ent.folder ?? '',
      ent.notes,
      ...ent.aliases,
      ...(ent.variants ?? []).map((v) => `${v.label} ${v.value}`),
      ...(ent.attributes ?? []).map((a) => `${a.key} ${a.value}`),
    ]
      .join(' ')
      .toLowerCase();
    if (!q || haystack.includes(q)) {
      results.push({
        id: ent.id,
        kind: 'entity',
        title: ent.name,
        snippet: `${ent.kind} — ${ent.shortDescription || ent.notes.slice(0, 80)}`,
      });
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
