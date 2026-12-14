/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { v4 as uuidv4 } from 'uuid';
import {
  BinderNode,
  BookZone,
  ContinuationSeparator,
  DocumentData,
  NodeType,
  PageStartRule,
  ProjectMeta,
  SectionRole,
  SpecialPageKind,
  TipTapNode,
} from '../types.js';
import { emptyDoc } from '../convert/tiptapHtml.js';
import {
  VALID_PAGE_STARTS,
  VALID_SECTION_ROLES,
  VALID_SEPARATORS,
  VALID_SPECIAL_KINDS,
} from '../latex/sectionRoles.js';
import {
  allZoneTrees,
  findNode,
  findNodeAcrossZones,
  getZoneList,
  walkBinder,
} from './binderHelpers.js';
import { loadDoc, saveDoc } from './docStore.js';
import { loadProject, saveProject } from './projectMetaStore.js';
import { createDocSnapshot } from './snapshotStore.js';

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

export async function moveNodesToTrash(
  projectId: string,
  nodeIds: string[]
): Promise<{ project: ProjectMeta; trashedCount: number }> {
  const targetSet = new Set(nodeIds.map(String).filter(Boolean));
  const project = await loadProject(projectId);
  if (targetSet.size === 0) {
    return { project, trashedCount: 0 };
  }

  let trashedCount = 0;
  const extractFromList = (list: BinderNode[]): BinderNode[] => {
    const kept: BinderNode[] = [];
    for (const node of list) {
      if (targetSet.has(node.id)) {
        project.trash.push(node);
        trashedCount += 1;
        continue;
      }
      if (node.children && node.children.length > 0) {
        node.children = extractFromList(node.children);
      }
      kept.push(node);
    }
    return kept;
  };

  if (project.frontMatter) {
    project.frontMatter = extractFromList(project.frontMatter);
  }
  project.binder = extractFromList(project.binder);
  if (project.backMatter) {
    project.backMatter = extractFromList(project.backMatter);
  }

  if (trashedCount === 0) {
    return { project, trashedCount: 0 };
  }
  const saved = await saveProject(project);
  return { project: saved, trashedCount };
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

function normalizeDocRoot(node: TipTapNode | undefined): TipTapNode {
  if (node && node.type === 'doc' && Array.isArray(node.content) && node.content.length > 0) {
    return node;
  }
  return emptyDoc();
}

function isEmptyParagraph(node: TipTapNode): boolean {
  if (node.type !== 'paragraph') return false;
  if (!Array.isArray(node.content) || node.content.length === 0) return true;
  return node.content.every((c) => c.type === 'text' && (!c.text || c.text === ''));
}

export async function splitBinderDoc(
  projectId: string,
  docId: string,
  input: {
    beforeDoc: TipTapNode;
    afterDoc: TipTapNode;
    newTitle?: string;
  }
): Promise<{ project: ProjectMeta; newNode: BinderNode; beforeDoc: DocumentData }> {
  const project = await loadProject(projectId);
  const found = findNodeAcrossZones(project, docId);
  if (!found || found.node.type !== 'doc') {
    throw new Error(`Document node not found: ${docId}`);
  }

  const existing = await loadDoc(projectId, docId);
  await createDocSnapshot(projectId, docId, {
    label: 'Before split',
    auto: true,
    docOverride: existing,
  }).catch(() => {});
  const savedBefore = await saveDoc(projectId, {
    id: docId,
    doc: normalizeDocRoot(input.beforeDoc),
    synopsis: existing.synopsis,
    notes: existing.notes,
    ...(existing.status ? { status: existing.status } : {}),
    ...(existing.wordTarget ? { wordTarget: existing.wordTarget } : {}),
    updatedAt: new Date().toISOString(),
  });

  const baseTitle = found.node.title?.trim() || 'Untitled Section';
  const newTitle = input.newTitle?.trim() || `${baseTitle} (Part 2)`;
  const created = await createBinderNode(projectId, {
    title: newTitle,
    type: 'doc',
    afterNodeId: docId,
    doc: normalizeDocRoot(input.afterDoc),
    includeInCompile: found.node.includeInCompile,
    compileRole: found.node.compileRole,
  });

  return {
    project: created.project,
    newNode: created.node,
    beforeDoc: savedBefore,
  };
}

export async function mergeBinderDocs(
  projectId: string,
  firstDocId: string,
  secondDocId: string
): Promise<{ project: ProjectMeta; mergedDoc: DocumentData }> {
  if (!firstDocId || !secondDocId || firstDocId === secondDocId) {
    throw new Error('Two distinct document nodes are required to merge');
  }
  const project = await loadProject(projectId);
  const firstFound = findNodeAcrossZones(project, firstDocId);
  const secondFound = findNodeAcrossZones(project, secondDocId);
  if (!firstFound || firstFound.node.type !== 'doc') {
    throw new Error(`Document node not found: ${firstDocId}`);
  }
  if (!secondFound || secondFound.node.type !== 'doc') {
    throw new Error(`Target document node not found: ${secondDocId}`);
  }

  const first = await loadDoc(projectId, firstDocId);
  const second = await loadDoc(projectId, secondDocId);
  await createDocSnapshot(projectId, firstDocId, {
    label: 'Before merge',
    auto: true,
    docOverride: first,
  }).catch(() => {});

  const firstNodes = [...(first.doc?.content ?? [])];
  const secondNodes = [...(second.doc?.content ?? [])];
  while (firstNodes.length > 0 && secondNodes.length > 0 && isEmptyParagraph(firstNodes[firstNodes.length - 1])) {
    firstNodes.pop();
  }
  while (firstNodes.length > 0 && secondNodes.length > 0 && isEmptyParagraph(secondNodes[0])) {
    secondNodes.shift();
  }
  const combinedContent = [...firstNodes, ...secondNodes];
  const mergedTipTap: TipTapNode = {
    type: 'doc',
    content: combinedContent.length > 0 ? combinedContent : [{ type: 'paragraph' }],
  };

  const mergedSynopsis = [first.synopsis, second.synopsis]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
  const mergedNotes = [first.notes, second.notes]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join('\n\n');

  const mergedDoc = await saveDoc(projectId, {
    id: firstDocId,
    doc: mergedTipTap,
    synopsis: mergedSynopsis,
    notes: mergedNotes,
    ...(first.status ? { status: first.status } : {}),
    ...(first.wordTarget ? { wordTarget: first.wordTarget } : {}),
    updatedAt: new Date().toISOString(),
  });

  const updatedProject = await moveNodeToTrash(projectId, secondDocId);
  return {
    project: updatedProject,
    mergedDoc,
  };
}
